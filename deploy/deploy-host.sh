#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/xqq-study}"
SERVICE_NAME="${SERVICE_NAME:-xqq-study}"
STAGING_DIR="${STAGING_DIR:-/tmp/xqq-study-release}"
BACKUP_ROOT="${BACKUP_ROOT:-${APP_DIR}/backups}"
BACKUP_RETENTION_COUNT="${BACKUP_RETENTION_COUNT:-2}"
WEB_ASSET_RETENTION_DAYS="${WEB_ASSET_RETENTION_DAYS:-14}"

NODE_MODULES_NEW="${APP_DIR}/node_modules.new"
NODE_MODULES_OLD="${APP_DIR}/node_modules.old"
WEB_DIST_CURRENT="${APP_DIR}/apps/web/dist"
WEB_DIST_NEW="${APP_DIR}/apps/web/dist.new"
COMPANION_DIST_CURRENT="${WEB_DIST_CURRENT}/live2d/study-companion"
CONNECTION_QUESTION_FIX_SCRIPT="${APP_DIR}/apps/server/dist/scripts/fix-connection-question-options.js"
QUESTION_CLASSIFICATION_UPDATE_SCRIPT="${APP_DIR}/apps/server/dist/scripts/apply-question-classification.js"
QUESTION_EXPLANATION_UPDATE_SCRIPT="${APP_DIR}/apps/server/dist/scripts/apply-question-explanations.js"
AI_TRAINER_QUESTION_BANK_SYNC_SCRIPT="${APP_DIR}/apps/server/dist/scripts/sync-ai-trainer-question-bank.js"
QUESTION_EXPLANATION_UPDATE_FILE="${APP_DIR}/deploy/question-explanation-updates.json"
AI_TRAINER_RAW_BANK_FILE="${APP_DIR}/data/raw/ai_trainer_preliminary_500_questions.json"
AI_TRAINER_CLASSIFICATION_FILE="${APP_DIR}/data/classified/ai-trainer-question-classification.json"
AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE="${APP_DIR}/data/compiled/ai-trainer-structured-explanations.json"
AI_TRAINER_REPORTS_DIR="${APP_DIR}/data/ai-trainer-content/reports"
AI_TRAINER_RAW_IMAGES_DIR="${APP_DIR}/data/raw/images"
PUBLIC_QUESTION_IMAGES_DIR="${APP_DIR}/images"
AI_TRAINER_CORRECTIONS_DOCUMENT="${APP_DIR}/docs/ai-trainer-answer-corrections.md"
FORBIDDEN_COMPANION_DIST_DIRECTORIES=(
  "layers-imagegen"
  "layers-canonical"
  "layers"
  "layers-photoshop"
  "docs"
  "audits"
)
BACKUP_DIR=""
SWAP_STARTED="false"
REUSE_CURRENT_NODE_MODULES="false"

log() {
  printf '[deploy] %s\n' "$*"
}

fail() {
  log "$*"
  exit 1
}

require_command() {
  command -v "$1" >/dev/null 2>&1 || fail "missing command: $1"
}

require_path() {
  test -e "${STAGING_DIR}/$1" || fail "artifact missing: $1"
}

validate_deployment_paths() {
  local app_dir_real
  local staging_dir_real
  local backup_root_real

  app_dir_real="$(realpath -m -- "${APP_DIR}")"
  staging_dir_real="$(realpath -m -- "${STAGING_DIR}")"
  backup_root_real="$(realpath -m -- "${BACKUP_ROOT}")"

  case "${app_dir_real}" in
    /|/opt|/tmp|/var|/usr|/home)
      fail "refusing unsafe application directory: ${app_dir_real}"
      ;;
  esac
  case "${staging_dir_real}" in
    /|/opt|/tmp|/var|/usr|/home|"${app_dir_real}"|"${app_dir_real}"/*)
      fail "refusing unsafe staging directory: ${staging_dir_real}"
      ;;
  esac
  case "${backup_root_real}" in
    "${app_dir_real}"/*)
      ;;
    *)
      fail "backup root must be inside application directory: ${backup_root_real}"
      ;;
  esac
}

backup_path() {
  local source_path="$1"
  local backup_name="$2"

  if [ -e "${source_path}" ]; then
    cp -a "${source_path}" "${BACKUP_DIR}/${backup_name}"
  fi
}

restore_path() {
  local backup_path="$1"
  local target_path="$2"

  rm -rf "${target_path}"
  if [ -e "${backup_path}" ]; then
    mkdir -p "$(dirname "${target_path}")"
    cp -a "${backup_path}" "${target_path}"
  fi
}

rollback() {
  if [ "${SWAP_STARTED}" != "true" ] || [ -z "${BACKUP_DIR}" ]; then
    return
  fi

  log "rolling back release"
  systemctl stop "${SERVICE_NAME}" >/dev/null 2>&1 || true

  restore_path "${BACKUP_DIR}/package.json" "${APP_DIR}/package.json"
  restore_path "${BACKUP_DIR}/package-lock.json" "${APP_DIR}/package-lock.json"
  restore_path "${BACKUP_DIR}/server-package.json" "${APP_DIR}/apps/server/package.json"
  restore_path "${BACKUP_DIR}/web-package.json" "${APP_DIR}/apps/web/package.json"
  restore_path "${BACKUP_DIR}/shared-package.json" "${APP_DIR}/packages/shared/package.json"
  restore_path "${BACKUP_DIR}/question-classification.json" "${APP_DIR}/data/classified/question-classification.json"
  restore_path "${BACKUP_DIR}/ai-trainer-question-classification.json" "${AI_TRAINER_CLASSIFICATION_FILE}"
  restore_path "${BACKUP_DIR}/ai_trainer_preliminary_500_questions.json" "${AI_TRAINER_RAW_BANK_FILE}"
  restore_path "${BACKUP_DIR}/ai-trainer-structured-explanations.json" "${AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE}"
  restore_path "${BACKUP_DIR}/ai-trainer-content-reports" "${AI_TRAINER_REPORTS_DIR}"
  restore_path "${BACKUP_DIR}/ai-trainer-raw-images" "${AI_TRAINER_RAW_IMAGES_DIR}"
  restore_path "${BACKUP_DIR}/question-images" "${PUBLIC_QUESTION_IMAGES_DIR}"
  restore_path "${BACKUP_DIR}/ai-trainer-answer-corrections.md" "${AI_TRAINER_CORRECTIONS_DOCUMENT}"
  restore_path "${BACKUP_DIR}/server-dist" "${APP_DIR}/apps/server/dist"
  restore_path "${BACKUP_DIR}/web-dist" "${APP_DIR}/apps/web/dist"
  restore_path "${BACKUP_DIR}/shared-dist" "${APP_DIR}/packages/shared/dist"

  if [ "${REUSE_CURRENT_NODE_MODULES}" != "true" ] && [ -d "${NODE_MODULES_OLD}" ]; then
    rm -rf "${APP_DIR}/node_modules"
    mv "${NODE_MODULES_OLD}" "${APP_DIR}/node_modules"
  fi

  systemctl start "${SERVICE_NAME}" >/dev/null 2>&1 || true
}

prepare_dependencies() {
  if [ -d "${STAGING_DIR}/node_modules" ]; then
    log "use production dependencies from artifact"
    mv "${STAGING_DIR}/node_modules" "${NODE_MODULES_NEW}"
    return
  fi

  if [ -d "${APP_DIR}/node_modules" ] &&
    [ -f "${APP_DIR}/package-lock.json" ] &&
    cmp -s "${STAGING_DIR}/package-lock.json" "${APP_DIR}/package-lock.json"; then
    log "reuse current production dependencies"
    REUSE_CURRENT_NODE_MODULES="true"
    return
  fi

  log "install production dependencies"
  cd "${STAGING_DIR}"
  npm ci --omit=dev --no-audit --no-fund
  mv "${STAGING_DIR}/node_modules" "${NODE_MODULES_NEW}"
}

publish_web_dist() {
  mkdir -p "${WEB_DIST_CURRENT}"

  find "${WEB_DIST_NEW}" -mindepth 1 -maxdepth 1 ! -name 'index.html' -exec cp -a -t "${WEB_DIST_CURRENT}" {} +

  if [ -f "${WEB_DIST_NEW}/index.html" ]; then
    cp -a "${WEB_DIST_NEW}/index.html" "${WEB_DIST_CURRENT}/index.html"
  fi

  prune_forbidden_companion_dist_assets
  rm -rf "${WEB_DIST_NEW}"
}

prune_forbidden_companion_dist_assets() {
  if [ ! -d "${COMPANION_DIST_CURRENT}" ]; then
    return
  fi

  case "${COMPANION_DIST_CURRENT}" in
    "${WEB_DIST_CURRENT}/live2d/study-companion")
      ;;
    *)
      fail "refusing to prune companion dist outside web dist: ${COMPANION_DIST_CURRENT}"
      ;;
  esac

  local forbidden_directory
  for forbidden_directory in "${FORBIDDEN_COMPANION_DIST_DIRECTORIES[@]}"; do
    case "${forbidden_directory}" in
      ''|*'/'*|*'..'*)
        fail "invalid forbidden companion dist directory: ${forbidden_directory}"
        ;;
    esac

    if [ -e "${COMPANION_DIST_CURRENT}/${forbidden_directory}" ]; then
      rm -rf -- "${COMPANION_DIST_CURRENT}/${forbidden_directory}"
      log "removed forbidden companion dist asset directory: live2d/study-companion/${forbidden_directory}"
    fi
  done
}

cleanup_old_web_assets() {
  case "${WEB_ASSET_RETENTION_DAYS}" in
    ''|*[!0-9]*)
      log "skip old web asset cleanup because WEB_ASSET_RETENTION_DAYS is invalid"
      return
      ;;
  esac

  if [ "${WEB_ASSET_RETENTION_DAYS}" = "0" ]; then
    return
  fi

  find "${WEB_DIST_CURRENT}" -maxdepth 1 -type f \( -name '*.js' -o -name '*.css' \) -mtime +"${WEB_ASSET_RETENTION_DAYS}" -delete || true
}

cleanup_old_backups() {
  case "${BACKUP_RETENTION_COUNT}" in
    ''|*[!0-9]*)
      fail "BACKUP_RETENTION_COUNT must be a positive integer"
      ;;
  esac
  if [ "${BACKUP_RETENTION_COUNT}" -lt 1 ]; then
    fail "BACKUP_RETENTION_COUNT must be at least 1"
  fi

  local backup_root_real
  local current_backup_real
  backup_root_real="$(realpath "${BACKUP_ROOT}")"
  current_backup_real="$(realpath "${BACKUP_DIR}")"

  local backup_directories=()
  local backup_entry
  while IFS= read -r -d '' backup_entry; do
    backup_directories+=("${backup_entry#*$'\t'}")
  done < <(find "${backup_root_real}" -mindepth 1 -maxdepth 1 -type d -printf '%T@\t%p\0' | sort -z -nr)

  local backup_index
  for ((backup_index = BACKUP_RETENTION_COUNT; backup_index < ${#backup_directories[@]}; backup_index += 1)); do
    local old_backup_real
    old_backup_real="$(realpath "${backup_directories[backup_index]}")"
    case "${old_backup_real}" in
      "${backup_root_real}"/*)
        ;;
      *)
        fail "refusing to remove backup outside backup root: ${old_backup_real}"
        ;;
    esac
    if [ "${old_backup_real}" = "${current_backup_real}" ]; then
      fail "refusing to remove the current deployment backup"
    fi
    rm -rf -- "${old_backup_real}"
    log "removed old backup: ${old_backup_real}"
  done
}

apply_connection_question_fix() {
  test -f "${CONNECTION_QUESTION_FIX_SCRIPT}" || fail "missing connection question fix script: ${CONNECTION_QUESTION_FIX_SCRIPT}"

  log "fix connection question options"
  cd "${APP_DIR}"
  node "${CONNECTION_QUESTION_FIX_SCRIPT}"
}

apply_question_classification_updates() {
  test -f "${QUESTION_CLASSIFICATION_UPDATE_SCRIPT}" || fail "missing question classification update script: ${QUESTION_CLASSIFICATION_UPDATE_SCRIPT}"

  log "apply question classification"
  cd "${APP_DIR}"
  node "${QUESTION_CLASSIFICATION_UPDATE_SCRIPT}"
}

apply_question_explanation_updates() {
  test -f "${QUESTION_EXPLANATION_UPDATE_SCRIPT}" || fail "missing question explanation update script: ${QUESTION_EXPLANATION_UPDATE_SCRIPT}"
  test -f "${QUESTION_EXPLANATION_UPDATE_FILE}" || fail "missing question explanation update file: ${QUESTION_EXPLANATION_UPDATE_FILE}"

  log "apply question explanations"
  cd "${APP_DIR}"
  QUESTION_EXPLANATION_UPDATE_FILE="${QUESTION_EXPLANATION_UPDATE_FILE}" node "${QUESTION_EXPLANATION_UPDATE_SCRIPT}"
}

sync_ai_trainer_question_bank() {
  test -f "${AI_TRAINER_QUESTION_BANK_SYNC_SCRIPT}" || fail "missing AI trainer question bank sync script: ${AI_TRAINER_QUESTION_BANK_SYNC_SCRIPT}"

  log "sync AI trainer question bank"
  cd "${APP_DIR}"
  node "${AI_TRAINER_QUESTION_BANK_SYNC_SCRIPT}"
}

on_error() {
  local exit_code="$?"
  rollback
  log "failed with exit code ${exit_code}"
  journalctl -u "${SERVICE_NAME}" -n 80 --no-pager || true
  exit "${exit_code}"
}

trap on_error ERR

require_command npm
require_command node
require_command systemctl
require_command curl
require_command nginx
require_command cmp
require_command find
require_command realpath
require_command sort
require_command mktemp
require_command date

validate_deployment_paths

test -d "${STAGING_DIR}" || fail "staging directory does not exist: ${STAGING_DIR}"
test -f "${APP_DIR}/.env" || fail "missing runtime env file: ${APP_DIR}/.env"

for path_to_check in \
  package.json \
  package-lock.json \
  apps/server/package.json \
  apps/server/dist \
  apps/web/package.json \
  apps/web/dist \
  data/classified/question-classification.json \
  data/classified/ai-trainer-question-classification.json \
  data/compiled/ai-trainer-structured-explanations.json \
  data/ai-trainer-content/reports \
  data/raw/ai_trainer_preliminary_500_questions.json \
  data/raw/images \
  docs/ai-trainer-answer-corrections.md \
  packages/shared/package.json \
  packages/shared/dist
do
  require_path "${path_to_check}"
done

rm -rf "${NODE_MODULES_NEW}"
prepare_dependencies

log "prepare release"
mkdir -p \
  "${APP_DIR}/apps/server" \
  "${APP_DIR}/apps/web" \
  "${APP_DIR}/data/classified" \
  "${APP_DIR}/data/compiled" \
  "${APP_DIR}/data/ai-trainer-content" \
  "${APP_DIR}/data/raw" \
  "${APP_DIR}/docs" \
  "${APP_DIR}/packages/shared" \
  "${BACKUP_ROOT}"

BACKUP_DIR="$(mktemp -d "${BACKUP_ROOT}/$(date +%Y%m%d-%H%M%S)-flow-XXXXXX")"

backup_path "${APP_DIR}/package.json" "package.json"
backup_path "${APP_DIR}/package-lock.json" "package-lock.json"
backup_path "${APP_DIR}/apps/server/package.json" "server-package.json"
backup_path "${APP_DIR}/apps/web/package.json" "web-package.json"
backup_path "${APP_DIR}/packages/shared/package.json" "shared-package.json"
backup_path "${APP_DIR}/data/classified/question-classification.json" "question-classification.json"
backup_path "${AI_TRAINER_CLASSIFICATION_FILE}" "ai-trainer-question-classification.json"
backup_path "${AI_TRAINER_RAW_BANK_FILE}" "ai_trainer_preliminary_500_questions.json"
backup_path "${AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE}" "ai-trainer-structured-explanations.json"
backup_path "${AI_TRAINER_REPORTS_DIR}" "ai-trainer-content-reports"
backup_path "${AI_TRAINER_RAW_IMAGES_DIR}" "ai-trainer-raw-images"
backup_path "${PUBLIC_QUESTION_IMAGES_DIR}" "question-images"
backup_path "${AI_TRAINER_CORRECTIONS_DOCUMENT}" "ai-trainer-answer-corrections.md"
backup_path "${APP_DIR}/apps/server/dist" "server-dist"
backup_path "${APP_DIR}/apps/web/dist" "web-dist"
backup_path "${APP_DIR}/packages/shared/dist" "shared-dist"

rm -rf \
  "${APP_DIR}/apps/server/dist.new" \
  "${WEB_DIST_NEW}" \
  "${APP_DIR}/packages/shared/dist.new"

cp -a "${STAGING_DIR}/apps/server/dist" "${APP_DIR}/apps/server/dist.new"
cp -a "${STAGING_DIR}/apps/web/dist" "${WEB_DIST_NEW}"
cp -a "${STAGING_DIR}/packages/shared/dist" "${APP_DIR}/packages/shared/dist.new"

log "swap release files"
SWAP_STARTED="true"
systemctl stop "${SERVICE_NAME}"

if [ "${REUSE_CURRENT_NODE_MODULES}" != "true" ]; then
  rm -rf "${NODE_MODULES_OLD}"
  if [ -d "${APP_DIR}/node_modules" ]; then
    mv "${APP_DIR}/node_modules" "${NODE_MODULES_OLD}"
  fi
  mv "${NODE_MODULES_NEW}" "${APP_DIR}/node_modules"
fi

cp -a "${STAGING_DIR}/package.json" "${APP_DIR}/package.json"
cp -a "${STAGING_DIR}/package-lock.json" "${APP_DIR}/package-lock.json"
cp -a "${STAGING_DIR}/apps/server/package.json" "${APP_DIR}/apps/server/package.json"
cp -a "${STAGING_DIR}/apps/web/package.json" "${APP_DIR}/apps/web/package.json"
cp -a "${STAGING_DIR}/packages/shared/package.json" "${APP_DIR}/packages/shared/package.json"
cp -a "${STAGING_DIR}/data/classified/question-classification.json" "${APP_DIR}/data/classified/question-classification.json"
cp -a "${STAGING_DIR}/data/classified/ai-trainer-question-classification.json" "${AI_TRAINER_CLASSIFICATION_FILE}"
cp -a "${STAGING_DIR}/data/raw/ai_trainer_preliminary_500_questions.json" "${AI_TRAINER_RAW_BANK_FILE}"
cp -a "${STAGING_DIR}/data/compiled/ai-trainer-structured-explanations.json" "${AI_TRAINER_STRUCTURED_EXPLANATIONS_FILE}"
rm -rf "${AI_TRAINER_REPORTS_DIR}" "${AI_TRAINER_RAW_IMAGES_DIR}" "${PUBLIC_QUESTION_IMAGES_DIR}"
cp -a "${STAGING_DIR}/data/ai-trainer-content/reports" "${AI_TRAINER_REPORTS_DIR}"
cp -a "${STAGING_DIR}/data/raw/images" "${AI_TRAINER_RAW_IMAGES_DIR}"
cp -a "${STAGING_DIR}/data/raw/images" "${PUBLIC_QUESTION_IMAGES_DIR}"
cp -a "${STAGING_DIR}/docs/ai-trainer-answer-corrections.md" "${AI_TRAINER_CORRECTIONS_DOCUMENT}"

rm -rf "${APP_DIR}/apps/server/dist" "${APP_DIR}/packages/shared/dist"
mv "${APP_DIR}/apps/server/dist.new" "${APP_DIR}/apps/server/dist"
mv "${APP_DIR}/packages/shared/dist.new" "${APP_DIR}/packages/shared/dist"
publish_web_dist

if [ -d "${STAGING_DIR}/deploy" ]; then
  rm -rf "${APP_DIR}/deploy"
  cp -a "${STAGING_DIR}/deploy" "${APP_DIR}/deploy"
fi

apply_connection_question_fix
apply_question_classification_updates
apply_question_explanation_updates
sync_ai_trainer_question_bank

log "restart service"
systemctl start "${SERVICE_NAME}"
sleep 3
systemctl is-active --quiet "${SERVICE_NAME}"
curl -fsS http://127.0.0.1:3001/health >/dev/null

nginx -t
systemctl reload nginx
cleanup_old_web_assets

cleanup_old_backups
SWAP_STARTED="false"
if [ "${REUSE_CURRENT_NODE_MODULES}" != "true" ] && ! rm -rf "${NODE_MODULES_OLD}"; then
  log "warning: failed to remove previous node_modules directory"
fi
log "completed"
