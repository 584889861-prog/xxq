
import { useState, type ReactNode } from 'react';
import {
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
  SettingOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { Breadcrumb, Button as AntdButton, Descriptions, Drawer, Space, Tag } from 'antd';
import { PageContainer, ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { Button as MobileButton, Dialog, NavBar, TabBar, Toast } from 'antd-mobile';
import type { User } from '../api/client';
import type { ViewName } from '../types';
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

export function DesktopAppShell({
  activeView,
  darkMode,
  pageTitle,
  user,
  children,
  onLogout,
  onMenuAction,
  onNavigate,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  pageTitle?: string;
  user: User;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onMenuAction: (actionKey: SidebarMenuActionKey) => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onToggleDarkMode: () => void;
}) {
  const [isProfileDrawerOpen, setIsProfileDrawerOpen] = useState(false);
  const activeNavigationLabel = pageTitle ?? getNavigationLabel(activeView);
  const route = {
    path: '/',
    routes: SIDEBAR_NAVIGATION_ITEMS.map(toProLayoutRoute),
  };

  return (
    <div className={darkMode ? 'proAppShell dark' : 'proAppShell'}>
      <ProLayout
        title="HCIP 安全刷题"
        logo={<SafetyCertificateOutlined style={{ fontSize: 24 }} />}
        route={route}
        location={{ pathname: getViewPath(activeView) }}
        menu={{ type: 'group' }}
        menuFooterRender={() => (
          <div className="desktopSiderUserPanel">
            <AntdButton
              block
              type="text"
              icon={<SettingOutlined />}
              aria-label="打开个人设置面板"
              onClick={() => setIsProfileDrawerOpen(true)}
            >
              <span>{user.username}</span>
              <small>个人/设置</small>
            </AntdButton>
          </div>
        )}
        menuItemRender={(item: MenuDataItem, dom: ReactNode) => {
          const menuKey = String(item.key ?? '');
          const menuPath = typeof item.path === 'string' ? item.path : '';
          return (
            <span
              className="proMenuItem"
              role="button"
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
        }}
      >
        <PageContainer
          title={activeNavigationLabel}
          subTitle={activeView === 'dashboard' ? '按练习、考试、复习节奏统一调度' : undefined}
          extra={activeView === 'dashboard' ? <Tag color="success">Pro 工作台</Tag> : undefined}
        >
          <Breadcrumb
            className="appBreadcrumb"
            items={[
              { title: '首页' },
              { title: activeNavigationLabel },
            ]}
          />
          <main className="proAppContent">{children}</main>
          <BuildVersion className="desktopBuildVersion" />
        </PageContainer>
      </ProLayout>
      <Drawer
        className={darkMode ? 'desktopProfileDrawer dark' : 'desktopProfileDrawer'}
        title="个人/设置"
        placement="right"
        width={400}
        open={isProfileDrawerOpen}
        onClose={() => setIsProfileDrawerOpen(false)}
      >
        <ProfileSettingsContent
          darkMode={darkMode}
          user={user}
          onClose={() => setIsProfileDrawerOpen(false)}
          onLogoutAction={onLogout}
          onNavigate={onNavigate}
          onToggleDarkMode={onToggleDarkMode}
        />
      </Drawer>
    </div>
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
    path: item.viewName ? getViewPath(item.viewName) : undefined,
    key: item.key,
    name: item.label,
    icon: item.icon,
    viewName: item.viewName,
    actionKey: item.actionKey,
    children: childRoutes,
  };
}

export function MobileAppShell({
  activeView,
  darkMode,
  hideBottomNavigation,
  user,
  children,
  onLogout,
  onNavigate,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  hideBottomNavigation: boolean;
  user: User;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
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
        <span className="mobileShellTitle">HCIP 安全刷题</span>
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
        title="快捷入口与个人中心"
        placement="bottom"
        height="auto"
        open={isProfileDrawerOpen}
        onClose={() => setIsProfileDrawerOpen(false)}
      >
        <ProfileSettingsContent
          darkMode={darkMode}
          user={user}
          onClose={() => setIsProfileDrawerOpen(false)}
          onLogoutAction={confirmMobileLogout}
          onNavigate={onNavigate}
          onToggleDarkMode={onToggleDarkMode}
        />
      </Drawer>
    </div>
  );
}

function ProfileSettingsContent({
  darkMode,
  user,
  onClose,
  onLogoutAction,
  onNavigate,
  onToggleDarkMode,
}: {
  darkMode: boolean;
  user: User;
  onClose: () => void;
  onLogoutAction: () => Promise<boolean | void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onToggleDarkMode: () => void;
}) {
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

  return (
    <div className="profileDrawerContent">
      <div className="mobileQuickEntryGrid" aria-label="快捷入口">
        <AntdButton icon={<DashboardOutlined />} onClick={() => navigateFromProfile('dashboard')}>
          工作台
        </AntdButton>
        <AntdButton icon={<PlayCircleOutlined />} onClick={() => navigateFromProfile('practice')}>
          顺序刷题
        </AntdButton>
        <AntdButton icon={<FieldTimeOutlined />} onClick={() => navigateFromProfile('review')}>
          记忆复习
        </AntdButton>
        <AntdButton icon={<FileDoneOutlined />} onClick={() => navigateFromProfile('exam')}>
          模拟考试
        </AntdButton>
        <AntdButton icon={<CloseCircleOutlined />} onClick={() => navigateFromProfile('wrong')}>
          错题本
        </AntdButton>
        <AntdButton icon={<HeartOutlined />} onClick={() => navigateFromProfile('favorite')}>
          收藏题
        </AntdButton>
        <AntdButton icon={<LineChartOutlined />} onClick={() => navigateFromProfile('stats')}>
          学习数据
        </AntdButton>
        <AntdButton icon={<CalendarOutlined />} onClick={() => navigateFromProfile('plan')}>
          学习计划
        </AntdButton>
      </div>
      <Descriptions
        column={1}
        size="small"
        items={[
          { key: 'username', label: '账号', children: user.username },
          { key: 'goal', label: '学习目标', children: '学习计划页统一维护考试日期、目标分和每日任务' },
          { key: 'preference', label: '刷题偏好', children: '刷题页可设置本次题量、自动下一题和答错解析' },
        ]}
      />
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
