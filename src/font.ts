// Bundled font for 3D text. Without one, drei's <Text> downloads fonts at runtime
// and sometimes mixes in italic glyphs. (troika supports .woff, not .woff2.)
export { default as FONT } from '@fontsource/inter/files/inter-latin-400-normal.woff?url'
export { default as FONT_BOLD } from '@fontsource/inter/files/inter-latin-700-normal.woff?url'
