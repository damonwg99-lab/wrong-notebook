import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MarkdownRenderer } from '@/components/markdown-renderer';

describe('Markdown 公式与图片', () => {
    it('渲染 mhchem 化学式', () => {
        const html = renderToStaticMarkup(<MarkdownRenderer content={'$\\ce{H2SO4}$'} />);
        expect(html).toContain('katex');
        expect(html).toContain('H');
        expect(html).toContain('SO');
    });

    it('把 note-image: token 解析为鉴权图片地址', () => {
        const html = renderToStaticMarkup(
            <MarkdownRenderer
                content={'![x](note-image:abc123)'}
                resolveImageSrc={(src) => src.startsWith('note-image:') ? `/api/notes/images/${src.slice('note-image:'.length)}` : src}
            />,
        );
        expect(html).toContain('src="/api/notes/images/abc123"');
    });
});
