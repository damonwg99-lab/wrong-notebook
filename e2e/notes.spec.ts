import { test, expect, type Page } from './support/fixtures';
import { ADMIN_PASSWORD } from './helpers';

async function login(page: Page) {
    await page.goto('/login');
    await page.getByLabel(/邮箱|Email/).fill('admin@localhost');
    await page.getByLabel(/^密码$|^Password$/).fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /登录|Login/ }).click();
    await page.waitForURL('**/admin', { timeout: 15000 });
}

test('新建课堂笔记、渲染化学公式并在列表中搜索到', async ({ page }) => {
    test.setTimeout(90000);
    await login(page);
    const title = `E2E 课堂笔记 ${Date.now()}`;
    await page.goto('/notes/new?kind=classroom');
    await page.getByPlaceholder(/给这条笔记起个标题|Give this note a title/).fill(title);
    await page.getByPlaceholder(/用 Markdown 记录|Write in Markdown/).fill('## 重点\n\n$\\ce{H2SO4}$');
    await page.getByRole('button', { name: /保存|Save/ }).click();
    await page.waitForURL(/\/notes\/[a-z0-9]+$/, { timeout: 30000 });
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.locator('.katex').first()).toBeVisible();

    await page.goto('/notes');
    await page.getByPlaceholder(/搜索标题|Search title/).fill(title);
    await page.getByRole('button', { name: /搜索|Search/ }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 15000 });
});
