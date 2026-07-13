import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appShellPath = resolve(dirname(fileURLToPath(import.meta.url)), 'AppShell.tsx');
const stylesPath = resolve(dirname(fileURLToPath(import.meta.url)), '../styles.css');

describe('DesktopAppShell source contracts', () => {
  it('keeps the desktop sider collapse controlled and labels icon-only items', () => {
    const source = readFileSync(appShellPath, 'utf8');

    expect(source).toMatch(/const \[isSiderCollapsed, setIsSiderCollapsed\] = useState\(false\);/u);
    expect(source).toMatch(/collapsed=\{isSiderCollapsed\}/u);
    expect(source).toMatch(/onCollapse=\{setIsSiderCollapsed\}/u);
    expect(source).not.toMatch(/collapsed=\{false\}/u);
    expect(source).toMatch(/import \{[^}]*Tooltip[^}]*\} from 'antd';/su);
    expect(source).toMatch(/subMenuItemRender=\{\(item: MenuDataItem, dom: ReactNode\) =>/u);
    expect(source).toMatch(/<Tooltip[\s\S]*title=\{label\}[\s\S]*placement="right"/u);
    expect(source).toMatch(/data-tooltip=\{label\}/u);
    expect(source).toMatch(/className="desktopSiderUserText"/u);
    expect(source).toMatch(/className="desktopSiderUserName"/u);
  });

  it('keeps desktop content from rendering duplicate page headers', () => {
    const source = readFileSync(appShellPath, 'utf8');

    expect(source).toMatch(/<PageContainer[\s\S]*title=\{false\}/u);
    expect(source).not.toMatch(/className="appBreadcrumb"/u);
    expect(source).not.toMatch(/Pro 工作台/u);
  });

  it('uses the AI trainer identity and delegates quick-plan behavior to the tested helper', () => {
    const source = readFileSync(appShellPath, 'utf8');

    expect(source).not.toContain('HCIP 安全刷题');
    expect(source.match(/publicConfig\.product\.shortName/gu)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(source).toContain('createStudyPlanQuickEditFormValues');
    expect(source).toContain('createStudyPlanQuickEditPayload(values, studyPlan, publicConfig)');
    expect(source).not.toContain('function toStudyPlanPayload');
  });

  it('keeps plan request failure explicit, retryable, and unable to save', () => {
    const source = readFileSync(appShellPath, 'utf8');

    expect(source).toContain("useState<StudyPlanLoadState>({ status: 'loading' })");
    expect(source).toContain('loadProfileSettingsContent');
    expect(source).toContain('message="学习计划加载失败"');
    expect(source).toContain('setSettingsLoadRequestId((currentRequestId) => currentRequestId + 1)');
    expect(source).toContain('disabled={!canSaveStudyPlan(studyPlanLoadState)}');
    expect(source).not.toContain('setStudyPlan(null);');
  });

  it('keeps the long mobile AI trainer label readable on narrow viewports', () => {
    const source = readFileSync(stylesPath, 'utf8');
    const itemRuleStart = source.indexOf('.mobileRouteTabs .adm-tab-bar-item {');
    const iconRuleStart = source.indexOf('.mobileRouteTabs .adm-tab-bar-item-icon {');
    const titleRuleStart = source.indexOf('.mobileRouteTabs .adm-tab-bar-item-title {');
    const activeRuleStart = source.indexOf('.mobileRouteTabs .adm-tab-bar-item-active {');
    const itemRule = source.slice(itemRuleStart, iconRuleStart);
    const titleRule = source.slice(titleRuleStart, activeRuleStart);

    expect(itemRule).toContain('min-width: 0;');
    expect(titleRule).toContain('min-height: 2.4em;');
    expect(titleRule).toContain('white-space: normal;');
    expect(titleRule).toContain('overflow-wrap: anywhere;');
  });
});
