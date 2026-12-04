// Built-in themes. A theme = CSS variables + optional icon pack/icons + optional extra CSS.
// Users add their own as JSON files in <userData>/themes/ (same shape). `extends` inherits a theme.
window.BuiltinThemes = {
  dark: {
    name: 'dark', label: 'Dark', iconPack: 'outline',
    vars: {}
  },
  light: {
    name: 'light', label: 'Light', iconPack: 'outline',
    vars: {
      '--bg': '#f5f5f7', '--fg': '#111114', '--fg-dim': '#55555c',
      '--accent': '#1b8a3a', '--surface': '#e3e3e8',
      '--shadow': '0 6px 20px rgba(0, 0, 0, .25)'
    }
  },
  neon: {
    name: 'neon', label: 'Neon', extends: 'dark', iconPack: 'filled',
    vars: {
      '--bg': '#05060a', '--fg': '#e8fff6', '--accent': '#00ffa3',
      '--surface': '#0f1a17', '--radius-dock': '28px'
    },
    css: '#island { outline: 1px solid rgba(0, 255, 163, .35); }'
  }
};
