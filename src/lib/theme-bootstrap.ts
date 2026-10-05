export type ThemeMode = "system" | "light" | "dark";

export const THEME_STORAGE_KEY = "tasktreker.theme";

/**
 * Инлайн-скрипт для <head>: применяет тему до первой отрисовки, иначе на
 * тёмной теме виден всплеск светлого фона (SPEC 7.1.11).
 *
 * Модуль намеренно без "use client", чтобы его можно было импортировать
 * из серверного layout: экспорт из client-модуля недоступен серверным
 * компонентам на границе RSC.
 */
export function themeBootstrapScript(serverTheme: ThemeMode): string {
  return `(function(){try{
var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})||${JSON.stringify(serverTheme)};
var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);
document.documentElement.classList.toggle('dark',d);
document.documentElement.style.colorScheme=d?'dark':'light';
}catch(e){}})();`;
}