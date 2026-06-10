
import type { ReactNode } from 'react';
import { Breadcrumb, Button as AntdButton, Tag } from 'antd';
import { PageContainer, ProLayout, type MenuDataItem } from '@ant-design/pro-components';
import { Button as MobileButton, NavBar, TabBar } from 'antd-mobile';
import { LogOut, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { User } from '../api/client';
import type { ViewName } from '../types';
import { getNavigationLabel, NAVIGATION_ITEMS } from './navigation';

export function DesktopAppShell({
  activeView,
  darkMode,
  user,
  children,
  onLogout,
  onNavigate,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  user: User;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onToggleDarkMode: () => void;
}) {
  const activeNavigationLabel = getNavigationLabel(activeView);
  const route = {
    path: '/',
    routes: NAVIGATION_ITEMS.map((item) => ({
      path: `/${item.key}`,
      key: item.key,
      name: item.label,
      icon: item.icon,
    })),
  };

  return (
    <div className={darkMode ? 'proAppShell dark' : 'proAppShell'}>
      <ProLayout
        title="HCIP 安全刷题"
        logo={<ShieldCheck size={24} />}
        route={route}
        location={{ pathname: `/${activeView}` }}
        menu={{ type: 'group' }}
        menuItemRender={(item: MenuDataItem, dom: ReactNode) => {
          const viewName = item.key as ViewName | undefined;
          return (
            <span className="proMenuItem" onClick={() => viewName && void onNavigate(viewName)}>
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
            icon={darkMode ? <Sun size={17} /> : <Moon size={17} />}
            onClick={onToggleDarkMode}
          >
            {darkMode ? '日间' : '夜间'}
          </AntdButton>,
          <AntdButton key="logout" type="text" icon={<LogOut size={17} />} onClick={() => void onLogout()}>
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
        </PageContainer>
      </ProLayout>
    </div>
  );
}

export function MobileAppShell({
  activeView,
  darkMode,
  user,
  children,
  onLogout,
  onNavigate,
  onToggleDarkMode
}: {
  activeView: ViewName;
  darkMode: boolean;
  user: User;
  children: ReactNode;
  onLogout: () => Promise<void>;
  onNavigate: (viewName: ViewName) => Promise<void>;
  onToggleDarkMode: () => void;
}) {
  return (
    <div className={darkMode ? 'mobileAppShell dark' : 'mobileAppShell'}>
      <NavBar
        back={null}
        right={(
          <div className="mobileShellActions">
            <MobileButton size="mini" fill="none" onClick={onToggleDarkMode}>
              {darkMode ? <Sun size={17} /> : <Moon size={17} />}
            </MobileButton>
            <MobileButton size="mini" fill="none" onClick={() => void onLogout()}>
              <LogOut size={17} />
            </MobileButton>
          </div>
        )}
      >
        <span className="mobileShellTitle">HCIP 安全刷题</span>
      </NavBar>
      <div className="mobileShellUser">{user.username}</div>
      <main className="mobileAppContent">{children}</main>
      <TabBar activeKey={activeView} onChange={(key) => void onNavigate(key as ViewName)} className="mobileRouteTabs">
        {NAVIGATION_ITEMS.map((item) => (
          <TabBar.Item key={item.key} icon={item.icon} title={item.label} />
        ))}
      </TabBar>
    </div>
  );
}
