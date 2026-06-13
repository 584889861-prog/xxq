
import { useState, type ReactNode } from 'react';
import {
  AimOutlined,
  CloseCircleOutlined,
  HeartOutlined,
  LineChartOutlined,
  LogoutOutlined,
  MoonOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { Breadcrumb, Button as AntdButton, Descriptions, Drawer, Space, Tag } from 'antd';
import { PageContainer, ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { Button as MobileButton, Dialog, NavBar, TabBar } from 'antd-mobile';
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
        avatarProps={{
          title: user.username,
          size: 'small',
          style: { cursor: 'pointer' },
          onClick: () => setIsProfileDrawerOpen(true),
        }}
        actionsRender={() => [
          <AntdButton
            key="profile"
            type="text"
            icon={<SettingOutlined />}
            onClick={() => setIsProfileDrawerOpen(true)}
          >
            个人/设置
          </AntdButton>,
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
        <Drawer
          title="个人中心"
          width={420}
          open={isProfileDrawerOpen}
          onClose={() => setIsProfileDrawerOpen(false)}
        >
          <div className="profileDrawerContent">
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
              <AntdButton
                block
                icon={<AimOutlined />}
                onClick={() => {
                  setIsProfileDrawerOpen(false);
                  void onNavigate('plan');
                }}
              >
                学习目标
              </AntdButton>
              <AntdButton
                block
                icon={<SettingOutlined />}
                onClick={() => {
                  setIsProfileDrawerOpen(false);
                  void onNavigate('practice');
                }}
              >
                刷题偏好
              </AntdButton>
              <AntdButton block danger icon={<LogoutOutlined />} onClick={() => void onLogout()}>
                退出登录
              </AntdButton>
            </Space>
          </div>
        </Drawer>
      </ProLayout>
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

  const mobileShellClassName = [
    'mobileAppShell',
    darkMode ? 'dark' : '',
    hideBottomNavigation ? 'immersive' : '',
  ].filter(Boolean).join(' ');

  return (
    <div className={mobileShellClassName}>
      <NavBar
        back={null}
        left={(
          <MobileButton
            aria-label="打开快捷菜单"
            className="mobileShellProfileButton"
            fill="none"
            title="个人/设置"
            onClick={() => setIsProfileDrawerOpen(true)}
          >
            <SettingOutlined />
            <span>个人/设置</span>
          </MobileButton>
        )}
        right={(
          <div className="mobileShellActions">
            <MobileButton
              aria-label={darkMode ? '切换日间主题' : '切换夜间主题'}
              className="mobileShellTextButton"
              fill="none"
              title={darkMode ? '切换日间主题' : '切换夜间主题'}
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
        className="mobileProfileDrawer"
        title="快捷入口与个人中心"
        placement="bottom"
        height="auto"
        open={isProfileDrawerOpen}
        onClose={() => setIsProfileDrawerOpen(false)}
      >
        <div className="profileDrawerContent">
          <div className="mobileQuickEntryGrid" aria-label="移动端快捷入口">
            <AntdButton
              icon={<CloseCircleOutlined />}
              onClick={() => {
                setIsProfileDrawerOpen(false);
                void onNavigate('wrong');
              }}
            >
              错题本
            </AntdButton>
            <AntdButton
              icon={<HeartOutlined />}
              onClick={() => {
                setIsProfileDrawerOpen(false);
                void onNavigate('favorite');
              }}
            >
              收藏题
            </AntdButton>
            <AntdButton
              icon={<LineChartOutlined />}
              onClick={() => {
                setIsProfileDrawerOpen(false);
                void onNavigate('stats');
              }}
            >
              数据统计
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
            <AntdButton
              block
              icon={<AimOutlined />}
              onClick={() => {
                setIsProfileDrawerOpen(false);
                void onNavigate('plan');
              }}
            >
              学习目标
            </AntdButton>
            <AntdButton
              block
              icon={<SettingOutlined />}
              onClick={() => {
                setIsProfileDrawerOpen(false);
                void onNavigate('practice');
              }}
            >
              刷题偏好
            </AntdButton>
            <AntdButton
              block
              danger
              icon={<LogoutOutlined />}
              onClick={() => {
                setIsProfileDrawerOpen(false);
                void confirmMobileLogout();
              }}
            >
              退出登录
            </AntdButton>
          </Space>
        </div>
      </Drawer>
    </div>
  );
}
