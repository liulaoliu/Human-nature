// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import JSZip from 'jszip'
import { extractEpub, itemsToText, parsePageRange } from './importers'

describe('parsePageRange', () => {
  it('空 = 全部页', () => {
    expect(parsePageRange('', 3)).toEqual([1, 2, 3])
    expect(parsePageRange(undefined, 2)).toEqual([1, 2])
  })
  it('区间与单页混用，去重排序', () => {
    expect(parsePageRange('2-4,6,3', 8)).toEqual([2, 3, 4, 6])
  })
  it('越界被夹住', () => {
    expect(parsePageRange('0-99', 3)).toEqual([1, 2, 3])
  })
})

describe('itemsToText', () => {
  it('hasEOL 断行，纵向大间距当段落', () => {
    const items = [
      { str: 'Hello', transform: [0, 0, 0, 0, 0, 100], height: 10, hasEOL: false },
      { str: ' world', transform: [0, 0, 0, 0, 0, 100], height: 10, hasEOL: true },
      { str: 'Second para', transform: [0, 0, 0, 0, 0, 80], height: 10, hasEOL: true },
    ]
    expect(itemsToText(items)).toBe('Hello world\n\nSecond para')
  })
  it('忽略没有 str 的项', () => {
    expect(itemsToText([{ transform: [0, 0, 0, 0, 0, 0] }, { str: 'ok', hasEOL: true }])).toBe('ok')
  })
})

describe('extractEpub：TE/Calibre 的 split 文件', () => {
  it('把 _split_000 的栏目名并进同一篇，标题取 te_article_title，不生成垃圾篇', async () => {
    const zip = new JSZip()
    zip.file('META-INF/container.xml', '<container><rootfiles><rootfile full-path="content.opf"/></rootfiles></container>')
    zip.file(
      'content.opf',
      `<package xmlns="http://www.idpf.org/2007/opf">
        <manifest>
          <item id="toc" href="text/part0000.html" media-type="application/xhtml+xml"/>
          <item id="a0" href="text/part0002_split_000.html" media-type="application/xhtml+xml"/>
          <item id="a1" href="text/part0002_split_001.html" media-type="application/xhtml+xml"/>
          <item id="b0" href="text/part0003_split_000.html" media-type="application/xhtml+xml"/>
          <item id="b1" href="text/part0003_split_001.html" media-type="application/xhtml+xml"/>
        </manifest>
        <spine>
          <itemref idref="toc"/><itemref idref="a0"/><itemref idref="a1"/>
          <itemref idref="b0"/><itemref idref="b1"/>
        </spine>
      </package>`,
    )
    zip.file(
      'text/part0000.html',
      '<html><body><h1>The Economist</h1><p>Contents Politics Business</p></body></html>',
    )
    zip.file(
      'text/part0002_split_000.html',
      '<html><body><p><span class="te_section_title">The world this week</span></p></body></html>',
    )
    zip.file(
      'text/part0002_split_001.html',
      '<html><body><p><span class="te_section_title">The world this week</span></p><h1 class="te_article_title">Politics</h1><h3 class="te_article_rubric">The world this week</h3><h3 class="te_article_datePublished">Sep 3rd 2026</h3><p>Body one.</p><p>Body two.</p><p class="link_navbar">downloaded by zlibrary</p></body></html>',
    )
    zip.file(
      'text/part0003_split_000.html',
      '<html><body><p><span class="te_section_title">The world this week</span></p></body></html>',
    )
    zip.file(
      'text/part0003_split_001.html',
      '<html><body><h1 class="te_article_title">Business</h1><p>Markets moved.</p></body></html>',
    )
    const bytes = await zip.generateAsync({ type: 'uint8array' })
    const file = { arrayBuffer: async () => bytes.buffer as ArrayBuffer } as unknown as File

    expect(await extractEpub(file)).toEqual([
      { title: 'Politics', text: 'Body one.\n\nBody two.' },
      { title: 'Business', text: 'Markets moved.' },
    ])
  })
})
