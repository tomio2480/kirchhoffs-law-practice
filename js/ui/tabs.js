// タブの切り替え．WAI-ARIA の tablist パターンに従い，矢印キーで選択が移る．
// 選択していないパネルは hidden="until-found" で隠し，ページ内検索から見つかるようにする．

const KEY_OFFSETS = { ArrowRight: 1, ArrowLeft: -1 };

export function initTabs(root) {
  const tablist = root.querySelector('[role="tablist"]');
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  const panelOf = (tab) => document.getElementById(tab.dataset.panel);

  function select(tab, { focus = false } = {}) {
    for (const item of tabs) {
      const selected = item === tab;
      item.setAttribute('aria-selected', String(selected));
      // フォーカスがタブ列へ入るときは，選択中のタブへ着地させる．
      item.tabIndex = selected ? 0 : -1;
      const panel = panelOf(item);
      if (selected) {
        panel.removeAttribute('hidden');
      } else {
        // 対応していないブラウザでは，通常の hidden として扱われる．
        panel.hidden = 'until-found';
      }
    }
    // タブ列が横にあふれているときは，選んだタブを見える位置へ寄せる．
    // container: 'nearest' により，ページ全体は動かさずタブ列だけを送る．
    if (tablist.scrollWidth > tablist.clientWidth) {
      tab.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
    }
    if (focus) {
      tab.focus();
    }
  }

  tablist.addEventListener('click', (event) => {
    const tab = event.target.closest('[role="tab"]');
    if (tab) {
      select(tab);
    }
  });

  // 矢印キーでフォーカスを移すと，そのタブが選ばれる（選択がフォーカスに従う）．
  tablist.addEventListener('keydown', (event) => {
    const index = tabs.indexOf(event.target.closest('[role="tab"]'));
    if (index === -1) {
      return;
    }
    let next = null;
    if (event.key in KEY_OFFSETS) {
      next = tabs[(index + KEY_OFFSETS[event.key] + tabs.length) % tabs.length];
    } else if (event.key === 'Home') {
      [next] = tabs;
    } else if (event.key === 'End') {
      next = tabs.at(-1);
    }
    if (next) {
      event.preventDefault();
      select(next, { focus: true });
    }
  });

  // ページ内検索が隠れたパネルの中で一致したら，そのタブを選択した状態へそろえる．
  for (const tab of tabs) {
    panelOf(tab).addEventListener('beforematch', () => select(tab));
  }

  // 「#kvl」のようなリンクで開いたときは，そのタブを選んだ状態で始める．
  const initial = tabs.find((tab) => `#${tab.id.replace(/^tab-/, '')}` === location.hash);
  if (initial) {
    select(initial);
  }
}
