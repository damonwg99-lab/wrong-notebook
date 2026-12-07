import { test, expect, type Page } from './support/fixtures';
import { ADMIN_PASSWORD } from './helpers';

async function login(page: Page) {
    await page.goto('/login');
    await page.getByLabel(/邮箱|Email/).fill('admin@localhost');
    await page.getByLabel(/^密码$|^Password$/).fill(ADMIN_PASSWORD);
    await page.getByRole('button', { name: /登录|Login/ }).click();
    await page.waitForURL('**/admin', { timeout: 15000 });
}

test('新建生词并完成一轮复习', async ({ page }) => {
    test.setTimeout(90000);
    await login(page);
    const bookRes = await page.request.post('/api/vocab/books', {
        data: { name: `E2E 词汇 ${Date.now()}` },
    });
    expect(bookRes.ok()).toBeTruthy();
    const book = await bookRes.json() as { id: string };
    const wordRes = await page.request.post('/api/vocab/words', {
        data: {
            bookId: book.id,
            lemma: 'run',
            surface: 'running',
            meaningZh: 'v. 跑',
            sourceText: 'He is running quickly.',
        },
    });
    expect(wordRes.ok()).toBeTruthy();

    await page.goto(`/vocab/review?bookId=${book.id}`);
    await expect(page.getByText('He is ____ quickly.')).toBeVisible({ timeout: 15000 });
    await page.getByRole('button', { name: /显示答案|Show Answer/ }).click();
    await expect(page.getByText('v. 跑')).toBeVisible();
    await page.getByRole('button', { name: /^一般$|^Good$/ }).click();
    await expect(page.getByText(/本轮复习完成|Review complete/)).toBeVisible({ timeout: 15000 });
});

// 首页统一录入改造后旧入口移除；待新流程 e2e 稳定后重写
test.skip('拍阅读在后台识别，完成后查看候选词', async ({ page, scenario }) => {
    test.setTimeout(120000);
    await login(page);
    const bookRes = await page.request.post('/api/vocab/books', {
        data: { name: `E2E 拍阅读 ${Date.now()}` },
    });
    expect(bookRes.ok()).toBeTruthy();
    const book = await bookRes.json() as { id: string };
    await scenario.db.dictionaryEntry.createMany({
        data: ['quick', 'brown', 'fox', 'jump', 'lazy', 'dog'].map((word) => ({
            word, lemma: word, translation: '测试释义', isCore: true, frq: 100,
        })),
    });

    await page.goto(`/vocab/${book.id}`);
    await page.locator('input[type="file"]').first().setInputFiles('src/__tests__/fixtures/images/multi-question-page.jpg');
    await expect(page.getByRole('heading', { name: /裁剪|Crop/ })).toBeVisible({ timeout: 30000 });
    await page.getByRole('button', { name: /确认|Confirm/ }).click();

    await expect(page.getByText(/提取生词|Extract words/).first()).toBeVisible({ timeout: 15000 });
    await expect.poll(async () => {
        const response = await page.request.get('/api/jobs?kind=vocab.extract');
        const data = await response.json() as { items: Array<{ status: string }> };
        return data.items[0]?.status;
    }, { timeout: 60000 }).toBe('succeeded');

    await page.getByRole('button', { name: /查看候选词|View candidates/ }).click();
    await expect(page.getByRole('heading', { name: /选择要加入的生词|Choose words/ })).toBeVisible({ timeout: 15000 });
});
