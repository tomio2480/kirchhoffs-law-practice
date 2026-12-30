// ページどうしのつながりと，マニュアルに載せる例を確かめる．
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MANUAL_EXAMPLE_NAMES, renderManualExample } from '../js/manual/examples.js';
import { count, xmlProblem } from './helpers.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TOOL = 'index.html';
const MANUALS = ['manual/student.html', 'manual/teacher.html'];
const PAGES = [TOOL, ...MANUALS];

const readPage = (page) => readFileSync(join(ROOT, page), 'utf8');

function attributeValues(html, name) {
  return [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map(([, value]) => value);
}

// ページが参照する先のうち，このリポジトリの中を指すもの．
function localReferences(html) {
  return [...attributeValues(html, 'href'), ...attributeValues(html, 'src')].filter(
    (target) => !/^[a-z][a-z0-9+.-]*:/i.test(target),
  );
}

// GitHub Pages で公開している場所．共有時に出す画像は，絶対 URL で指す必要がある．
const SITE_URL = 'https://tomio2480.github.io/kirchhoffs-law-practice/';

function metaContent(html, key) {
  const found = html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)">`));
  return found ? found[1] : null;
}

function exampleHolders(html) {
  return [...html.matchAll(/<[a-z]+\s[^>]*data-example="([^"]+)"[^>]*>/g)].map(([tag, name]) => ({ tag, name }));
}

test('どのページも，言語・表題・大見出しを 1 つずつ持つ', () => {
  for (const page of PAGES) {
    const html = readPage(page);
    assert.match(html, /<html lang="ja">/, `${page} に言語の指定が無い`);
    assert.match(html, /<title>[^<]+<\/title>/, `${page} に表題が無い`);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/, `${page} に表示幅の指定が無い`);
    assert.equal(count(html, /<h1[\s>]/g), 1, `${page} の大見出しが 1 つでない`);
    const ids = attributeValues(html, 'id');
    assert.equal(new Set(ids).size, ids.length, `${page} の id が重なっている`);
  }
});

test('ツールのページは，共有したときに出す題名・説明・画像を持つ', () => {
  const html = readPage(TOOL);
  const [, title] = html.match(/<title>([^<]+)<\/title>/);
  assert.equal(metaContent(html, 'og:title'), title, '共有時の題名が，ページの表題と違う');
  assert.equal(metaContent(html, 'og:description'), metaContent(html, 'description'), '共有時の説明が，ページの説明と違う');
  assert.equal(metaContent(html, 'og:url'), SITE_URL);
  assert.equal(metaContent(html, 'twitter:card'), 'summary_large_image');

  const image = metaContent(html, 'og:image') ?? '';
  assert.equal(image.startsWith(SITE_URL), true, `画像が公開先の URL を指していない: ${image}`);
  assert.equal(existsSync(join(ROOT, image.slice(SITE_URL.length))), true, `画像のファイルが無い: ${image}`);
  assert.equal((metaContent(html, 'og:image:alt') ?? '').length > 0, true, '画像の代替テキストが無い');
});

test('ページの中のリンクは，実在するファイルと見出しを指す', () => {
  for (const page of PAGES) {
    for (const reference of localReferences(readPage(page))) {
      const [path, fragment] = reference.split('#');
      const target = path === '' ? page : join(dirname(page), path).replaceAll('\\', '/');
      assert.equal(existsSync(join(ROOT, target)), true, `${page} の参照先が無い: ${reference}`);
      if (fragment) {
        assert.equal(
          attributeValues(readPage(target), 'id').includes(fragment),
          true,
          `${page} の参照先に見出しが無い: ${reference}`,
        );
      }
    }
  }
});

test('ツールとマニュアルは，互いに行き来できる', () => {
  const linksOf = (page) => localReferences(readPage(page)).map((reference) => join(dirname(page), reference.split('#')[0]).replaceAll('\\', '/'));
  for (const manual of MANUALS) {
    assert.equal(linksOf(TOOL).includes(manual), true, `ツールから ${manual} へのリンクが無い`);
    assert.equal(linksOf(manual).includes(TOOL), true, `${manual} からツールへのリンクが無い`);
    for (const other of MANUALS.filter((item) => item !== manual)) {
      assert.equal(linksOf(manual).includes(other), true, `${manual} から ${other} へのリンクが無い`);
    }
  }
});

test('マニュアルの目次は，本文の見出しをすべて挙げる', () => {
  for (const manual of MANUALS) {
    const html = readPage(manual);
    const headings = [...html.matchAll(/<h2 id="([^"]+)"/g)].map(([, id]) => id).filter((id) => id !== 'toc-heading');
    const listed = localReferences(html)
      .filter((reference) => reference.startsWith('#'))
      .map((reference) => reference.slice(1));
    assert.equal(headings.length > 0, true, `${manual} に見出しが無い`);
    assert.deepEqual(headings.filter((id) => !listed.includes(id)), [], `${manual} の目次に無い見出しがある`);
  }
});

test('マニュアルが載せる例は，すべて用意されている', () => {
  const used = new Set();
  for (const manual of MANUALS) {
    for (const { tag, name } of exampleHolders(readPage(manual))) {
      used.add(name);
      assert.equal(MANUAL_EXAMPLE_NAMES.includes(name), true, `${manual} が未定義の例を参照している: ${name}`);
      // 図の title と desc の id は，例を入れる要素の id から作る．
      assert.match(tag, /\sid="[^"]+"/, `${manual} の例 ${name} を入れる要素に id が無い`);
    }
  }
  assert.deepEqual(MANUAL_EXAMPLE_NAMES.filter((name) => !used.has(name)), [], 'どのマニュアルにも載らない例がある');
});

test('マニュアルの例は，図と途中式として描ける', () => {
  for (const name of MANUAL_EXAMPLE_NAMES) {
    const html = renderManualExample(name, `example-${name}`);
    assert.equal(typeof html, 'string');
    assert.equal(html.length > 0, true, `${name} が空である`);
    if (html.startsWith('<svg')) {
      assert.equal(xmlProblem(html), null, `${name} の図が整形式でない`);
      assert.match(html, new RegExp(`id="example-${name}-title"`));
    }
  }
  assert.equal(renderManualExample('no-such-example', 'x'), null);
});

test('マニュアルの本文が指す記号は，例の中に現れる', () => {
  // 本文は，既定の問題に出る記号（接続点 P，式①，閉回路 Ⅰ・Ⅱ，接続点 a・b）を名指しする．
  // 既定の問題を変えてこの検査が失敗したときは，マニュアルの本文も改める．
  assert.match(renderManualExample('kcl-figure', 'a'), />P</);
  assert.match(renderManualExample('kcl-steps', 'a'), /①/);
  const loops = renderManualExample('kvl-loops-figure', 'a');
  for (const mark of ['Ⅰ', 'Ⅱ', 'a', 'b']) {
    assert.match(loops, new RegExp(`>${mark}<`));
  }
  assert.match(renderManualExample('kvl-answer-figure', 'a'), /=\u00a0\d+\u00a0A</);
  assert.match(renderManualExample('kvl-steps', 'a'), /③/);
});
