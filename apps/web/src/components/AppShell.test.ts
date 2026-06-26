import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const appShellPath = resolve(dirname(fileURLToPath(import.meta.url)), 'AppShell.tsx');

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
});
