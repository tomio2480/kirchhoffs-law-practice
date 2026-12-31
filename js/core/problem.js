// 問題文に共通する表記の設定．

export const DEFAULT_TEXT_OPTIONS = Object.freeze({
  unitNotation: 'plain',
  ending: 'nasai',
  punctuation: 'comma-period',
});

const ENDINGS = { nasai: '求めなさい', yo: '求めよ' };

const PUNCTUATION = {
  'comma-period': ['，', '．'],
  'comma-maru': ['，', '。'],
  'ten-maru': ['、', '。'],
};

export function askVerb(ending) {
  return ENDINGS[ending] ?? ENDINGS.nasai;
}

// 文章は「，」「．」で組み立て，最後に利用者の選んだ句読点へ置き換える．
// 数値の小数点は半角の「.」のため，置き換えの対象にならない．
export function applyPunctuation(text, punctuation) {
  const [comma, period] = PUNCTUATION[punctuation] ?? PUNCTUATION['comma-period'];
  return text.replaceAll('，', comma).replaceAll('．', period);
}
