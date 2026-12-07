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
    await expect(page.getByText(/更多信息|More information/)).toBeVisible();
    await expect(page.getByText(/来源类型|Source type/)).toBeHidden();
    await page.getByRole('button', { name: /保存|Save/ }).click();
    await page.waitForURL(/\/notes\/[a-z0-9]+$/, { timeout: 30000 });
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await expect(page.locator('.katex').first()).toBeVisible();

    await page.goto('/notes');
    await page.getByPlaceholder(/搜索标题|Search title/).fill(title);
    await page.getByRole('button', { name: /搜索|Search/ }).click();
    await expect(page.getByText(title)).toBeVisible({ timeout: 15000 });
});

// 首页统一录入改造后旧入口移除；待新流程 e2e 稳定后重写
test.skip('拍笔记自动创建笔记并进入编辑页', async ({ page }) => {
    test.setTimeout(120000);
    await login(page);
    await page.goto('/notes');
    await page.locator('input[type="file"]').first().setInputFiles('src/__tests__/fixtures/images/multi-question-page.jpg');
    await expect(page.getByRole('heading', { name: /裁剪|Crop/ })).toBeVisible({ timeout: 30000 });
    await page.getByRole('button', { name: /确认|Confirm/ }).click();

    await expect(page.getByText(/识别笔记|Scan note/).first()).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => {
        const response = await page.request.get('/api/jobs?kind=note.ocr');
        const data = await response.json() as { items: Array<{ status: string }> };
        return data.items[0]?.status;
    }, { timeout: 60000 }).toBe('succeeded');

    await page.getByRole('link', { name: /^查看$|^Open$/ }).click();
    await page.waitForURL(/\/notes\/[a-z0-9]+\?edit=1$/, { timeout: 30000 });
    await expect(page.getByText(/已从照片识别，检查后保存|Recognized from a photo/)).toBeVisible();
    await expect(page.getByPlaceholder(/给这条笔记起个标题|Give this note a title/)).toHaveValue(/E2E 拍照笔记/);
});
