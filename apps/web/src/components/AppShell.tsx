
import type { ReactNode } from 'react';
import { LogoutOutlined, MoonOutlined, SafetyCertificateOutlined, SunOutlined } from '@ant-design/icons';
import { Breadcrumb, Button as AntdButton, Tag } from 'antd';
import { PageContainer, ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { Button as MobileButton, Dialog, NavBar, TabBar } from 'antd-mobile';
import type { User } from '../api/client';
import type { ViewName } from '../types';
import {
  getNavigationLabel,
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
        menuItemRender={(item: MenuDataItem, dom: ReactNode) => {
          const menuKey = String(item.key ?? '');
          return (
            <span
              className="proMenuItem"
              onClick={() => {
                if (isViewName(menuKey)) {
                  void onNavigate(menuKey);
                  return;
                }
                if (menuKey) {
                  void onMenuAction(menuKey as SidebarMenuActionKey);
                }
              }}
            >
              {dom}
            </span>
          );
        }}
        avatarProps={{
          title: user.username,
          size: 'small',
        }}
        actionsRender={() => [
          <AntdButton
            key="theme"
            type="text"
            icon={darkMode ? <SunOutlined /> : <MoonOutlined />}
            onClick={onToggleDarkMode}
          >
            {darkMode ? '日间' : '夜间'}
          </AntdButton>,
          <AntdButton key="logout" type="text" icon={<LogoutOutlined />} onClick={() => void onLogout()}>
            退出
          </AntdButton>,
        ]}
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
    </div>
  );
}

function toProLayoutRoute(item: SidebarNavigationItem): MenuDataItem {
  const childRoutes = item.children?.map(toProLayoutRoute);
  return {
    path: item.viewName ? getViewPath(item.viewName) : undefined,
    key: item.key,
    name: item.label,
    icon: item.icon,
    children: childRoutes,
  };
}

export function MobileAppShell({
  activeView,
  darkMode,
  children,
  onLogout,
  onNavigate,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onToggleDarkMode: () => void;
}) {
  async function confirmMobileLogout() {
    const confirmed = await Dialog.confirm({
      title: '退出登录',
      content: '确认退出当前账号？',
      confirmText: '退出',
      cancelText: '取消',
    });
    if (confirmed) {
      await onLogout();
    }
  }

  return (
    <div className={darkMode ? 'mobileAppShell dark' : 'mobileAppShell'}>
      <NavBar
        back={null}
        right={(
          <div className="mobileShellActions">
            <MobileButton className="mobileShellIconButton" fill="none" onClick={onToggleDarkMode}>
              {darkMode ? <SunOutlined /> : <MoonOutlined />}
            </MobileButton>
            <MobileButton className="mobileShellIconButton" fill="none" onClick={() => void confirmMobileLogout()}>
              <LogoutOutlined />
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
      <TabBar activeKey={activeView} onChange={(key) => void onNavigate(key as ViewName)} className="mobileRouteTabs">
        {MOBILE_NAVIGATION_ITEMS.map((item) => (
          <TabBar.Item key={item.key} icon={item.icon} title={item.label} />
        ))}
      </TabBar>
    </div>
  );
}
