// テーマの保存キーと、最初の描画より前に当てる小さなスクリプト（layout の <head> に入れる）。
// サーバー側（layout）からも読むので "use client" にしない。
export const THEME_KEY = "kakei-vow:theme";

export const THEME_BOOT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
