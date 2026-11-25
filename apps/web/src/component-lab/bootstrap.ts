declare const __ORIPEL_COMPONENT_LAB__: boolean;
if (
  typeof __ORIPEL_COMPONENT_LAB__ === 'undefined' ||
  !__ORIPEL_COMPONENT_LAB__
)
  throw new Error('请使用 dev:lab 启动组件拆解台；普通入口不提供演示隔离。');

// Install boundaries before dynamically importing any product module. Do not
// read the native Storage getters, even when another page shares this origin.
function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear() {
      values.clear();
    },
    getItem(key) {
      return values.get(key) ?? null;
    },
    key(index) {
      return [...values.keys()][index] ?? null;
    },
    removeItem(key) {
      values.delete(key);
    },
    setItem(key, value) {
      values.set(String(key), String(value));
    },
  };
}
for (const name of ['localStorage', 'sessionStorage']) {
  Object.defineProperty(window, name, { value: memoryStorage() });
}
const nativeFetch = window.fetch.bind(window);
window.fetch = (input, init) => {
  const url = new URL(
    input instanceof Request ? input.url : String(input),
    location.href,
  );
  if (url.origin !== location.origin)
    return Promise.reject(new Error('拆解台不发送外部请求。'));
  return nativeFetch(input, init);
};
window.open = () => null;
function stopNavigation(event: Event) {
  const link = (event.target as Element).closest?.('a');
  if (!link) return;
  const url = new URL(link.href, location.href);
  if (
    url.origin === location.origin &&
    url.pathname === location.pathname &&
    url.hash
  )
    return;
  event.preventDefault();
  event.stopPropagation();
  window.dispatchEvent(
    new CustomEvent('lab-navigation', { detail: link.textContent?.trim() }),
  );
}
document.addEventListener('click', stopNavigation, true);
document.addEventListener('auxclick', stopNavigation, true);
document.addEventListener(
  'contextmenu',
  (event) => {
    if ((event.target as Element).closest?.('a')) event.preventDefault();
  },
  true,
);
// Uploaded demo images use only this document's randomly named database.
const opened = new Set<string>();
const openDatabase = indexedDB.open.bind(indexedDB);
indexedDB.open = (name, version) => {
  if (!name.startsWith('fff-start-component-lab-'))
    throw new Error('拆解台禁止打开业务数据库。');
  opened.add(name);
  return version === undefined
    ? openDatabase(name)
    : openDatabase(name, version);
};
window.addEventListener('pagehide', () => {
  for (const name of opened) indexedDB.deleteDatabase(name);
});
void import('./mount');
