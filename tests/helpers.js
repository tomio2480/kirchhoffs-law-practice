// テスト用の補助関数．

// SVG の文字列が整形式（タグの開閉が対応している）かを確かめる．不正なら理由を返す．
export function xmlProblem(markup) {
  const stack = [];
  const pattern = /<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g;
  let lastIndex = 0;
  for (const match of markup.matchAll(pattern)) {
    const between = markup.slice(lastIndex, match.index);
    if (between.includes('<') || between.includes('>')) {
      return `タグの外に山括弧がある: ${between.trim().slice(0, 40)}`;
    }
    lastIndex = match.index + match[0].length;
    const [, closing, name, , selfClosing] = match;
    if (closing) {
      const open = stack.pop();
      if (open !== name) {
        return `閉じタグ </${name}> が <${open}> と対応しない`;
      }
    } else if (!selfClosing) {
      stack.push(name);
    }
  }
  const tail = markup.slice(lastIndex);
  if (tail.includes('<') || tail.includes('>')) {
    return `解釈できない記述がある: ${tail.trim().slice(0, 40)}`;
  }
  return stack.length === 0 ? null : `閉じていないタグ: ${stack.join(', ')}`;
}

export function count(text, pattern) {
  return [...text.matchAll(pattern)].length;
}

// 0 以上 1 未満の値を順に返す，再現できる乱数．
export function seededRandom(seed = 1) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
