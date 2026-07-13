
import { useEffect, useState, type ReactNode } from 'react';
import {
  BookOutlined,
  CalendarOutlined,
  CloseCircleOutlined,
  DashboardOutlined,
  FieldTimeOutlined,
  FileDoneOutlined,
  HeartOutlined,
  LineChartOutlined,
  LogoutOutlined,
  MoonOutlined,
  PlayCircleOutlined,
  SafetyCertificateOutlined,
  SaveOutlined,
  SettingOutlined,
  SunOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Alert, Button as AntdButton, Drawer, Form, Input, InputNumber, Select, Space, Spin, Switch, Tooltip, message } from 'antd';
import { PageContainer, ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { Button as MobileButton, Dialog, NavBar, TabBar, Toast } from 'antd-mobile';
import {
  apiRequest,
  type PublicAppConfig,
  type StudyBaseLevel,
  type StudyPlan,
  type StudyPlanIntensity,
  type User,
  type UserProfileSettings,
} from '../api/client';
import { EXAM_CONSTANTS, PRACTICE_LIMITS, QUESTION_BANK_CONSTANTS, STUDY_PLAN_CONSTANTS, USER_PROFILE_CONSTANTS } from '../constants';
import type { ViewName } from '../types';
import { resolveDefaultQuestionBank, resolveDefaultQuestionBankId } from '../hooks/useAppController';
import { loadPracticeSettings, savePracticeSettings } from '../utils/practiceSettings';
import {
  findViewNameByPathname,
  getNavigationLabel,
  getSidebarActionKey,
  getViewPath,
  isViewName,
  MOBILE_NAVIGATION_ITEMS,
  SIDEBAR_NAVIGATION_ITEMS,
  type SidebarMenuActionKey,
  type SidebarNavigationItem,
} from './navigation';
import { BuildVersion } from './BuildVersion';

const DESKTOP_SIDER_WIDTH = 236;
const DESKTOP_MENU_TOOLTIP_DELAY_SECONDS = 0.25;
const PROFILE_SETTINGS_LABEL = '个人设置';
const SIDEBAR_ACTION_PATH_PREFIX = '/menu-action/';

export function DesktopAppShell({
  activeView,
  darkMode,
  profileSettings,
  publicConfig,
  user,
  children,
  onLogout,
  onMenuAction,
  onNavigate,
  onProfileSettingsSaved,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  profileSettings: UserProfileSettings | null;
  publicConfig: PublicAppConfig;
  user: User;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onMenuAction: (actionKey: SidebarMenuActionKey) => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onProfileSettingsSaved: (settings: UserProfileSettings) => void;
  onToggleDarkMode: () => void;
}) {
  const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);
  const [isSiderCollapsed, setIsSiderCollapsed] = useState(false);
  const desktopShellClassName = [
    'proAppShell',
    darkMode ? 'dark' : '',
    isSiderCollapsed ? 'collapsed' : '',
  ].filter(Boolean).join(' ');
  const route = {
    path: '/',
    routes: SIDEBAR_NAVIGATION_ITEMS.map(toProLayoutRoute),
  };

  return (
    <div className={desktopShellClassName}>
      <ProLayout
        title={publicConfig.product.shortName}
        logo={<SafetyCertificateOutlined style={{ fontSize: 24 }} />}
        route={route}
        location={{ pathname: getViewPath(activeView) }}
        collapsed={isSiderCollapsed}
        siderWidth={DESKTOP_SIDER_WIDTH}
        onCollapse={setIsSiderCollapsed}
        menu={{ type: 'group' }}
        menuFooterRender={() => (
          <div className="desktopSiderUserPanel">
            {renderCollapsedDesktopTooltip(
              <AntdButton
                block
                type="text"
                icon={<SettingOutlined />}
                aria-label="打开个人设置面板"
                title={isSiderCollapsed ? PROFILE_SETTINGS_LABEL : undefined}
                onClick={() => setIsProfileDrawerOpen(true)}
              >
                <span className="desktopSiderUserText">
                  <span>{PROFILE_SETTINGS_LABEL}</span>
                  <small className="desktopSiderUserName">{profileSettings?.displayName || user.username}</small>
                </span>
              </AntdButton>,
              PROFILE_SETTINGS_LABEL,
              isSiderCollapsed,
            )}
          </div>
        )}
        menuItemRender={(item: MenuDataItem, dom: ReactNode) => {
          const menuKey = String(item.key ?? '');
          const menuPath = typeof item.path === 'string' ? item.path : '';
          const menuLabel = getDesktopMenuLabel(item);
          const menuItemNode = (
            <span
              className="proMenuItem"
              role="button"
              aria-label={menuLabel}
              title={isSiderCollapsed ? menuLabel : undefined}
              tabIndex={0}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                handleDesktopMenuItemClick(menuKey, menuPath, onNavigate, onMenuAction);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' && event.key !== ' ') {
                  return;
                }
                event.preventDefault();
                handleDesktopMenuItemClick(menuKey, menuPath, onNavigate, onMenuAction);
              }}
            >
              {dom}
            </span>
          );
          return renderCollapsedDesktopTooltip(menuItemNode, menuLabel, isSiderCollapsed);
        }}
        subMenuItemRender={(item: MenuDataItem, dom: ReactNode) => {
          const menuLabel = getDesktopMenuLabel(item);
          return renderCollapsedDesktopTooltip(
            (
              <span
                className="proSubMenuItem"
                aria-label={menuLabel}
                title={isSiderCollapsed ? menuLabel : undefined}
              >
                {dom}
              </span>
            ),
            menuLabel,
            isSiderCollapsed,
          );
        }}
      >
        <PageContainer
          className="desktopPageContainer"
          title={false}
        >
          <main className="proAppContent">
            {children}
            <BuildVersion className="desktopBuildVersion" />
          </main>
        </PageContainer>
      </ProLayout>
      <Drawer
        className={darkMode ? 'desktopProfileDrawer dark' : 'desktopProfileDrawer'}
        title="个人设置"
        placement="right"
        width={400}
        open={isProfileDrawerOpen}
        onClose={() => setIsProfileDrawerOpen(false)}
      >
        <ProfileSettingsContent
          darkMode={darkMode}
          publicConfig={publicConfig}
          user={user}
          onClose={() => setIsProfileDrawerOpen(false)}
          onLogoutAction={onLogout}
          onNavigate={onNavigate}
          onProfileSettingsSaved={onProfileSettingsSaved}
          onToggleDarkMode={onToggleDarkMode}
        />
      </Drawer>
    </div>
  );
}

function getDesktopMenuLabel(item: MenuDataItem): string {
  if (typeof item.name === 'string' && item.name.trim()) {
    return item.name;
  }
  if (typeof item.key === 'string' && item.key.trim()) {
    return item.key;
  }
  return '菜单';
}

function renderCollapsedDesktopTooltip(node: ReactNode, label: string, isSiderCollapsed: boolean): ReactNode {
  if (!isSiderCollapsed) {
    return node;
  }

  return (
    <Tooltip title={label} placement="right" mouseEnterDelay={DESKTOP_MENU_TOOLTIP_DELAY_SECONDS}>
      <span className="desktopSiderTooltipAnchor" data-tooltip={label}>{node}</span>
    </Tooltip>
  );
}

function handleDesktopMenuItemClick(
  menuKey: string,
  menuPath: string,
  onNavigate: (viewName: ViewName) => Promise<void>,
  onMenuAction: (actionKey: SidebarMenuActionKey) => Promise<void>,
): void {
  const viewName = resolveDesktopMenuViewName(menuKey, menuPath);
  if (viewName) {
    void onNavigate(viewName);
    return;
  }

  const actionKey = getSidebarActionKey(menuKey);
  if (actionKey) {
    void onMenuAction(actionKey);
  }
}

function resolveDesktopMenuViewName(menuKey: string, menuPath: string): ViewName | null {
  if (isViewName(menuKey)) {
    return menuKey;
  }

  return findViewNameByPathname(menuPath) ?? findViewNameByPathname(menuKey);
}

function toProLayoutRoute(item: SidebarNavigationItem): MenuDataItem {
  const childRoutes = item.children?.map(toProLayoutRoute);
  return {
    path: item.viewName ? getViewPath(item.viewName) : createSidebarActionPath(item.actionKey),
    key: item.key,
    name: item.label,
    icon: item.icon,
    viewName: item.viewName,
    actionKey: item.actionKey,
    children: childRoutes,
  };
}

function createSidebarActionPath(actionKey: SidebarMenuActionKey | undefined): string | undefined {
  return actionKey ? `${SIDEBAR_ACTION_PATH_PREFIX}${actionKey}` : undefined;
}

export function MobileAppShell({
  activeView,
  darkMode,
  hideBottomNavigation,
  publicConfig,
  user,
  children,
  onLogout,
  onNavigate,
  onProfileSettingsSaved,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  hideBottomNavigation: boolean;
  publicConfig: PublicAppConfig;
  user: User;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onProfileSettingsSaved: (settings: UserProfileSettings) => void;
  onToggleDarkMode: () => void;
}) {
  const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);

  async function confirmMobileLogout(): Promise<boolean> {
    setIsProfileDrawerOpen(false);
    const confirmed = await Dialog.confirm({
      title: '退出登录',
      content: '确认退出当前账号？',
      confirmText: '退出',
      cancelText: '取消',
    });
    if (!confirmed) {
      return false;
    }
    try {
      await onLogout();
      Toast.show({ icon: 'success', content: '已退出登录' });
      return true;
    } catch (error) {
      Toast.show({ icon: 'fail', content: error instanceof Error ? error.message : '退出登录失败' });
      return false;
    }
  }

  const mobileShellClassName = [
    'mobileAppShell',
    darkMode ? 'dark' : '',
    hideBottomNavigation ? 'immersive' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={mobileShellClassName}>
      <NavBar
        back={null}
        left={hideBottomNavigation ? (
          <MobileButton
            aria-label="返回工作台"
            className="mobileShellProfileButton"
            fill="none"
            onClick={() => void onNavigate('dashboard')}
          >
            <DashboardOutlined />
            <span>工作台</span>
          </MobileButton>
        ) : (
          <MobileButton
            aria-label="打开快捷菜单"
            className="mobileShellProfileButton"
            fill="none"
            onClick={() => setIsProfileDrawerOpen(true)}
          >
            <SettingOutlined />
            <span>个人/设置</span>
          </MobileButton>
        )}
        right={(
          <div className="mobileShellActions">
            {hideBottomNavigation && (
              <MobileButton
                aria-label="打开快捷菜单"
                className="mobileShellTextButton"
                fill="none"
                onClick={() => setIsProfileDrawerOpen(true)}
              >
                <SettingOutlined />
                <span>菜单</span>
              </MobileButton>
            )}
            <MobileButton
              aria-label={darkMode ? '切换日间主题' : '切换夜间主题'}
              className="mobileShellTextButton"
              fill="none"
              onClick={onToggleDarkMode}
            >
              {darkMode ? <SunOutlined /> : <MoonOutlined />}
              <span>{darkMode ? '日间' : '夜间'}</span>
            </MobileButton>
          </div>
        )}
      >
        <span className="mobileShellTitle">{publicConfig.product.shortName}</span>
      </NavBar>
      <main className="mobileAppContent">
        {children}
        <BuildVersion className="mobileBuildVersion" />
      </main>
      {!hideBottomNavigation && (
        <TabBar activeKey={activeView} onChange={(key) => void onNavigate(key as ViewName)} className="mobileRouteTabs">
          {MOBILE_NAVIGATION_ITEMS.map((item) => (
            <TabBar.Item key={item.key} icon={item.icon} title={item.label} />
          ))}
        </TabBar>
      )}
      <Drawer
        className={darkMode ? 'mobileProfileDrawer dark' : 'mobileProfileDrawer'}
        title="个人设置"
        placement="bottom"
        height="auto"
        open={isProfileDrawerOpen}
        onClose={() => setIsProfileDrawerOpen(false)}
      >
        <ProfileSettingsContent
          darkMode={darkMode}
          publicConfig={publicConfig}
          user={user}
          onClose={() => setIsProfileDrawerOpen(false)}
          onLogoutAction={confirmMobileLogout}
          onNavigate={onNavigate}
          onProfileSettingsSaved={onProfileSettingsSaved}
          onToggleDarkMode={onToggleDarkMode}
        />
      </Drawer>
    </div>
  );
}

function ProfileSettingsContent({
  darkMode,
  publicConfig,
  user,
  onClose,
  onLogoutAction,
  onNavigate,
  onProfileSettingsSaved,
  onToggleDarkMode,
}: {
  darkMode: boolean;
  publicConfig: PublicAppConfig;
  user: User;
  onClose: () => void;
  onLogoutAction: () => Promise<boolean | void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onProfileSettingsSaved: (settings: UserProfileSettings) => void;
  onToggleDarkMode: () => void;
}) {
  const [profileForm] = Form.useForm<ProfileSettingsFormValues>();
  const [studyPlanForm] = Form.useForm<StudyPlanQuickFormValues>();
  const [profileSettings, setProfileSettings] = useState<UserProfileSettings | null>(null);
  const [studyPlan, setStudyPlan] = useState<StudyPlan | null>(null);
  const [isLoadingSettings, setIsLoadingSettings] = useState(true);
  const [isSavingProfileSettings, setIsSavingProfileSettings] = useState(false);
  const [isSavingStudyPlan, setIsSavingStudyPlan] = useState(false);
  const [settingsErrorMessage, setSettingsErrorMessage] = useState('');

  useEffect(() => {
    let isDisposed = false;

    async function loadProfileSettings() {
      setIsLoadingSettings(true);
      setSettingsErrorMessage('');
      try {
        const [profileResponse, studyPlanResponse] = await Promise.all([
          apiRequest<{ settings: UserProfileSettings }>('/api/profile/settings'),
          apiRequest<{ plan: StudyPlan | null }>('/api/study-plan'),
        ]);
        if (isDisposed) {
          return;
        }
        setProfileSettings(profileResponse.settings);
        setStudyPlan(studyPlanResponse.plan);
        profileForm.setFieldsValue(toProfileSettingsFormValues(profileResponse.settings));
        studyPlanForm.setFieldsValue(toStudyPlanQuickFormValues(studyPlanResponse.plan, publicConfig));
      } catch (error) {
        console.error('Load profile settings failed', error);
        if (!isDisposed) {
          setSettingsErrorMessage(error instanceof Error ? error.message : '个人设置加载失败');
          setStudyPlan(null);
          profileForm.setFieldsValue(createDefaultProfileSettingsFormValues());
          studyPlanForm.setFieldsValue(createDefaultStudyPlanQuickFormValues(publicConfig));
        }
      } finally {
        if (!isDisposed) {
          setIsLoadingSettings(false);
        }
      }
    }

    void loadProfileSettings();

    return () => {
      isDisposed = true;
    };
  }, [profileForm, publicConfig, studyPlanForm]);

  function navigateFromProfile(viewName: ViewName) {
    onClose();
    void onNavigate(viewName);
  }

  function handleThemeToggle() {
    onToggleDarkMode();
  }

  async function handleLogout() {
    const shouldCloseProfile = await onLogoutAction();
    if (shouldCloseProfile !== false) {
      onClose();
    }
  }

  async function saveProfileSettings(values: ProfileSettingsFormValues) {
    setIsSavingProfileSettings(true);
    setSettingsErrorMessage('');
    try {
      const response = await apiRequest<{ settings: UserProfileSettings }>('/api/profile/settings', {
        method: 'PUT',
        body: JSON.stringify(normalizeProfileSettingsFormValues(values)),
      });
      setProfileSettings(response.settings);
      onProfileSettingsSaved(response.settings);
      savePracticeSettings({
        ...loadPracticeSettings(),
        autoAdvanceOnCorrect: response.settings.autoAdvanceOnCorrect,
        revealAnswerOnWrong: response.settings.revealAnswerOnWrong,
        batchSize: response.settings.defaultBatchSize,
      });
      profileForm.setFieldsValue(toProfileSettingsFormValues(response.settings));
      message.success('个人设置已保存');
    } catch (error) {
      console.error('Save profile settings failed', error);
      const errorMessage = error instanceof Error ? error.message : '个人设置保存失败';
      setSettingsErrorMessage(errorMessage);
      message.error(errorMessage);
    } finally {
      setIsSavingProfileSettings(false);
    }
  }

  async function saveStudyPlan(values: StudyPlanQuickFormValues) {
    setIsSavingStudyPlan(true);
    setSettingsErrorMessage('');
    try {
      const response = await apiRequest<{ plan: StudyPlan }>('/api/study-plan', {
        method: 'PUT',
        body: JSON.stringify(toStudyPlanPayload(values, studyPlan, publicConfig)),
      });
      setStudyPlan(response.plan);
      studyPlanForm.setFieldsValue(toStudyPlanQuickFormValues(response.plan, publicConfig));
      message.success('学习计划已保存');
    } catch (error) {
      console.error('Save study plan from profile settings failed', error);
      const errorMessage = error instanceof Error ? error.message : '学习计划保存失败';
      setSettingsErrorMessage(errorMessage);
      message.error(errorMessage);
    } finally {
      setIsSavingStudyPlan(false);
    }
  }

  function resetProfileDefaults() {
    profileForm.setFieldsValue(createDefaultProfileSettingsFormValues());
  }

  const displayName = profileSettings?.displayName || user.username;

  return (
    <div className="profileDrawerContent">
      <div className="profileSettingsHeader">
        <span><UserOutlined /></span>
        <div>
          <strong>{displayName}</strong>
          <small>{user.username}</small>
        </div>
      </div>
      {settingsErrorMessage && (
        <Alert type="warning" showIcon message={settingsErrorMessage} />
      )}
      {isLoadingSettings ? (
        <div className="profileSettingsLoading">
          <Spin />
          <span>加载个人设置</span>
        </div>
      ) : (
        <>
          <Form<ProfileSettingsFormValues>
            form={profileForm}
            layout="vertical"
            className="profileSettingsForm"
            initialValues={createDefaultProfileSettingsFormValues()}
            onFinish={(values) => void saveProfileSettings(values)}
          >
            <section className="profileSettingsSection">
              <h3><UserOutlined />个人资料</h3>
              <Form.Item name="displayName" label="昵称">
                <Input maxLength={USER_PROFILE_CONSTANTS.MAX_DISPLAY_NAME_LENGTH} placeholder={user.username} />
              </Form.Item>
              <Form.Item name="bio" label="备注">
                <Input.TextArea maxLength={USER_PROFILE_CONSTANTS.MAX_BIO_LENGTH} autoSize={{ minRows: 2, maxRows: 4 }} />
              </Form.Item>
            </section>

            <section className="profileSettingsSection">
              <h3><PlayCircleOutlined />刷题设置</h3>
              <div className="profileSettingsGrid">
                <Form.Item name="defaultPracticeMode" label="默认题组">
                  <Select options={PROFILE_PRACTICE_MODE_OPTIONS} />
                </Form.Item>
                <Form.Item name="defaultPracticeRunMode" label="默认模式">
                  <Select options={PRACTICE_RUN_MODE_OPTIONS} />
                </Form.Item>
                <Form.Item name="defaultBatchSize" label="默认题量">
                  <InputNumber min={1} max={QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS} />
                </Form.Item>
              </div>
              <div className="profileSwitchList">
                <Form.Item name="skipMasteredByDefault" valuePropName="checked" label="默认跳过已掌握">
                  <Switch />
                </Form.Item>
                <Form.Item name="autoAdvanceOnCorrect" valuePropName="checked" label="答对自动下一题">
                  <Switch />
                </Form.Item>
                <Form.Item name="revealAnswerOnWrong" valuePropName="checked" label="答错展开参考答案">
                  <Switch />
                </Form.Item>
              </div>
            </section>

            <section className="profileSettingsSection">
              <h3><FieldTimeOutlined />学习设置</h3>
              <div className="profileSettingsGrid">
                <Form.Item name="dailyStudyMinutes" label="每日分钟">
                  <InputNumber min={USER_PROFILE_CONSTANTS.MIN_DAILY_STUDY_MINUTES} max={USER_PROFILE_CONSTANTS.MAX_DAILY_STUDY_MINUTES} />
                </Form.Item>
                <Form.Item name="reviewTaskIntensity" label="复习强度">
                  <Select options={REVIEW_TASK_INTENSITY_OPTIONS} />
                </Form.Item>
                <Form.Item name="reviewStudyMode" label="复习方式">
                  <Select options={REVIEW_STUDY_MODE_OPTIONS} />
                </Form.Item>
              </div>
              <Form.Item name="enableDailyReminder" valuePropName="checked" label="开启学习提醒">
                <Switch />
              </Form.Item>
            </section>

            <section className="profileSettingsSection">
              <h3><SettingOutlined />默认参数</h3>
              <div className="profileSettingsGrid">
                <Form.Item name="defaultExamQuestionCount" label="默认考题数">
                  <InputNumber min={EXAM_CONSTANTS.MIN_QUESTION_COUNT} max={EXAM_CONSTANTS.MAX_QUESTION_COUNT} />
                </Form.Item>
                <Form.Item name="defaultExamDurationMinutes" label="默认考试分钟">
                  <InputNumber min={1} max={EXAM_CONSTANTS.MAX_DURATION_MINUTES} />
                </Form.Item>
              </div>
            </section>

            <Space direction="vertical" className="profileFormActions">
              <AntdButton block type="primary" icon={<SaveOutlined />} htmlType="submit" loading={isSavingProfileSettings}>
                保存个人设置
              </AntdButton>
              <AntdButton block onClick={resetProfileDefaults}>
                恢复默认参数
              </AntdButton>
            </Space>
          </Form>

          <Form<StudyPlanQuickFormValues>
            form={studyPlanForm}
            layout="vertical"
            className="profileSettingsForm"
            initialValues={createDefaultStudyPlanQuickFormValues(publicConfig)}
            onFinish={(values) => void saveStudyPlan(values)}
          >
            <section className="profileSettingsSection">
              <h3><BookOutlined />学习计划</h3>
              <Form.Item name="examName" label="考试名称">
                <Input maxLength={120} />
              </Form.Item>
              <div className="profileSettingsGrid">
                <Form.Item name="examDate" label="考试日期">
                  <Input type="date" />
                </Form.Item>
                <Form.Item name="targetScore" label="目标分">
                  <InputNumber min={1} max={STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE} />
                </Form.Item>
                <Form.Item name="reminderTime" label="提醒时间">
                  <Input type="time" />
                </Form.Item>
                <Form.Item name="dailyMinutesWeekday" label="工作日分钟">
                  <InputNumber min={STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES} max={STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES} />
                </Form.Item>
                <Form.Item name="dailyMinutesWeekend" label="周末分钟">
                  <InputNumber min={STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES} max={STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES} />
                </Form.Item>
                <Form.Item name="planIntensity" label="计划节奏">
                  <Select options={PLAN_INTENSITY_OPTIONS} />
                </Form.Item>
                <Form.Item name="baseLevel" label="基础水平">
                  <Select options={BASE_LEVEL_OPTIONS} />
                </Form.Item>
              </div>
              <div className="profileSwitchList">
                <Form.Item name="secondRound" valuePropName="checked" label="二轮复习">
                  <Switch />
                </Form.Item>
                <Form.Item name="mockExamEnabled" valuePropName="checked" label="安排模考">
                  <Switch />
                </Form.Item>
              </div>
              <Space direction="vertical" className="profileFormActions">
                <AntdButton block type="primary" icon={<SaveOutlined />} htmlType="submit" loading={isSavingStudyPlan}>
                  保存学习计划
                </AntdButton>
                <AntdButton block icon={<CalendarOutlined />} onClick={() => navigateFromProfile('plan')}>
                  打开学习计划
                </AntdButton>
              </Space>
            </section>
          </Form>
        </>
      )}
      <div className="mobileQuickEntryGrid profileQuickEntryGrid" aria-label="快捷入口">
        <AntdButton icon={<DashboardOutlined />} onClick={() => navigateFromProfile('dashboard')}>
          工作台
        </AntdButton>
        <AntdButton icon={<PlayCircleOutlined />} onClick={() => navigateFromProfile('practice')}>
          刷题
        </AntdButton>
        <AntdButton icon={<FieldTimeOutlined />} onClick={() => navigateFromProfile('review')}>
          复习
        </AntdButton>
        <AntdButton icon={<FileDoneOutlined />} onClick={() => navigateFromProfile('exam')}>
          考试
        </AntdButton>
        <AntdButton icon={<CloseCircleOutlined />} onClick={() => navigateFromProfile('wrong')}>
          错题
        </AntdButton>
        <AntdButton icon={<HeartOutlined />} onClick={() => navigateFromProfile('favorite')}>
          收藏
        </AntdButton>
        <AntdButton icon={<LineChartOutlined />} onClick={() => navigateFromProfile('stats')}>
          数据
        </AntdButton>
        <AntdButton icon={<CalendarOutlined />} onClick={() => navigateFromProfile('plan')}>
          计划
        </AntdButton>
      </div>
      <Space direction="vertical" className="profileDrawerActions">
        <AntdButton block icon={darkMode ? <SunOutlined /> : <MoonOutlined />} onClick={handleThemeToggle}>
          {darkMode ? '切换日间' : '切换夜间'}
        </AntdButton>
        <AntdButton block danger icon={<LogoutOutlined />} onClick={() => void handleLogout()}>
          退出登录
        </AntdButton>
      </Space>
    </div>
  );
}

type ProfileSettingsFormValues = Omit<UserProfileSettings, 'updatedAt'>;

interface StudyPlanQuickFormValues {
  examName: string;
  examDate: string;
  targetScore: number;
  reminderTime: string | null;
  dailyMinutesWeekday: number;
  dailyMinutesWeekend: number;
  baseLevel: StudyBaseLevel;
  planIntensity: StudyPlanIntensity;
  secondRound: boolean;
  mockExamEnabled: boolean;
}

const PROFILE_PRACTICE_MODE_OPTIONS = [
  { label: '顺序刷题', value: 'sequential' },
  { label: '随机刷题', value: 'random' },
  { label: '未做题', value: 'unattempted' },
  { label: '必背题包', value: 'cramPack' },
  { label: '智能重复', value: 'repeat' },
];

const PRACTICE_RUN_MODE_OPTIONS = [
  { label: '正常', value: 'normal' },
  { label: '背题', value: 'memorize' },
  { label: '速刷', value: 'speed' },
];

const REVIEW_TASK_INTENSITY_OPTIONS = [
  { label: '快速', value: 'quick' },
  { label: '标准', value: 'standard' },
  { label: '完整', value: 'complete' },
];

const REVIEW_STUDY_MODE_OPTIONS = [
  { label: '答题', value: 'answer' },
  { label: '记忆', value: 'memorize' },
  { label: '混合', value: 'mixed' },
];

const BASE_LEVEL_OPTIONS = [
  { label: '零基础', value: 'zero' },
  { label: '有基础', value: 'basic' },
  { label: '复习冲刺', value: 'review' },
];

const PLAN_INTENSITY_OPTIONS = [
  { label: '轻量', value: 'light' },
  { label: '标准', value: 'standard' },
  { label: '冲刺', value: 'sprint' },
];

function createDefaultProfileSettingsFormValues(): ProfileSettingsFormValues {
  return {
    displayName: '',
    bio: '',
    defaultPracticeMode: 'sequential',
    defaultPracticeRunMode: 'normal',
    defaultBatchSize: PRACTICE_LIMITS.DEFAULT_BATCH_SIZE,
    skipMasteredByDefault: false,
    autoAdvanceOnCorrect: false,
    revealAnswerOnWrong: true,
    dailyStudyMinutes: USER_PROFILE_CONSTANTS.DEFAULT_DAILY_STUDY_MINUTES,
    reviewTaskIntensity: 'standard',
    reviewStudyMode: 'answer',
    defaultExamQuestionCount: EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT,
    defaultExamDurationMinutes: EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES,
    enableDailyReminder: true,
  };
}

function toProfileSettingsFormValues(settings: UserProfileSettings): ProfileSettingsFormValues {
  const { updatedAt: _updatedAt, ...formValues } = settings;
  return formValues;
}

function normalizeProfileSettingsFormValues(values: ProfileSettingsFormValues): ProfileSettingsFormValues {
  return {
    ...values,
    displayName: values.displayName.trim(),
    bio: values.bio.trim(),
    defaultBatchSize: normalizeFormInteger(values.defaultBatchSize, 1, QUESTION_BANK_CONSTANTS.TOTAL_QUESTIONS, PRACTICE_LIMITS.DEFAULT_BATCH_SIZE),
    dailyStudyMinutes: normalizeFormInteger(values.dailyStudyMinutes, USER_PROFILE_CONSTANTS.MIN_DAILY_STUDY_MINUTES, USER_PROFILE_CONSTANTS.MAX_DAILY_STUDY_MINUTES, USER_PROFILE_CONSTANTS.DEFAULT_DAILY_STUDY_MINUTES),
    defaultExamQuestionCount: normalizeFormInteger(values.defaultExamQuestionCount, EXAM_CONSTANTS.MIN_QUESTION_COUNT, EXAM_CONSTANTS.MAX_QUESTION_COUNT, EXAM_CONSTANTS.DEFAULT_QUESTION_COUNT),
    defaultExamDurationMinutes: normalizeFormInteger(values.defaultExamDurationMinutes, 1, EXAM_CONSTANTS.MAX_DURATION_MINUTES, EXAM_CONSTANTS.DEFAULT_DURATION_MINUTES),
  };
}

function createDefaultStudyPlanQuickFormValues(publicConfig: PublicAppConfig): StudyPlanQuickFormValues {
  return {
    examName: publicConfig.product.examName,
    examDate: createFutureDateValue(STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_DATE_OFFSET_DAYS),
    targetScore: STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE,
    reminderTime: STUDY_PLAN_CONSTANTS.DEFAULT_REMINDER_TIME,
    dailyMinutesWeekday: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY,
    dailyMinutesWeekend: STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND,
    baseLevel: 'zero',
    planIntensity: 'standard',
    secondRound: false,
    mockExamEnabled: true,
  };
}

function toStudyPlanQuickFormValues(plan: StudyPlan | null, publicConfig: PublicAppConfig): StudyPlanQuickFormValues {
  if (!plan) {
    return createDefaultStudyPlanQuickFormValues(publicConfig);
  }
  return {
    examName: plan.examName.trim() || publicConfig.product.examName,
    examDate: plan.examDate,
    targetScore: plan.targetScore,
    reminderTime: plan.reminderTime ?? '',
    dailyMinutesWeekday: plan.dailyMinutesWeekday,
    dailyMinutesWeekend: plan.dailyMinutesWeekend,
    baseLevel: plan.baseLevel,
    planIntensity: plan.planIntensity,
    secondRound: plan.secondRound,
    mockExamEnabled: plan.mockExamEnabled,
  };
}

function toStudyPlanPayload(
  values: StudyPlanQuickFormValues,
  currentPlan: StudyPlan | null,
  publicConfig: PublicAppConfig,
) {
  const activeQuestionBank = resolveDefaultQuestionBank(publicConfig);
  const totalQuestions = normalizeFormInteger(
    currentPlan?.totalQuestions ?? activeQuestionBank.totalQuestions,
    1,
    activeQuestionBank.totalQuestions,
    activeQuestionBank.totalQuestions,
  );
  return {
    examName: values.examName.trim() || publicConfig.product.examName,
    questionBankId: resolveDefaultQuestionBankId(publicConfig),
    examDate: values.examDate || createFutureDateValue(STUDY_PLAN_CONSTANTS.DEFAULT_EXAM_DATE_OFFSET_DAYS),
    targetScore: normalizeFormInteger(values.targetScore, 1, STUDY_PLAN_CONSTANTS.MAX_TARGET_SCORE, STUDY_PLAN_CONSTANTS.DEFAULT_TARGET_SCORE),
    reminderTime: values.reminderTime || null,
    totalQuestions,
    dailyMinutesWeekday: normalizeFormInteger(values.dailyMinutesWeekday, STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES, STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES, STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKDAY),
    dailyMinutesWeekend: normalizeFormInteger(values.dailyMinutesWeekend, STUDY_PLAN_CONSTANTS.MIN_DAILY_MINUTES, STUDY_PLAN_CONSTANTS.MAX_DAILY_MINUTES, STUDY_PLAN_CONSTANTS.DEFAULT_DAILY_MINUTES_WEEKEND),
    baseLevel: values.baseLevel,
    planIntensity: values.planIntensity,
    secondRound: values.secondRound,
    mockExamEnabled: values.mockExamEnabled,
  };
}

function normalizeFormInteger(value: unknown, minimum: number, maximum: number, fallback: number): number {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue)) {
    return fallback;
  }
  return Math.min(maximum, Math.max(minimum, Math.trunc(numericValue)));
}

function createFutureDateValue(offsetDays: number): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
