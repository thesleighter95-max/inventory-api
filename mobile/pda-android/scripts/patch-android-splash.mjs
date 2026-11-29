import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const root = new URL('../android/app/src/main/res/', import.meta.url);
const variants = ['values', 'values-v31'];
const colorFile = new URL('values/colors.xml', root);
await mkdir(new URL('values/', root), { recursive: true });
let colors = '';
try { colors = await readFile(colorFile, 'utf8'); } catch {}
if (!colors.includes('name="dshLaunchBackground"')) {
  if (!colors.includes('<resources')) colors = '<?xml version="1.0" encoding="utf-8"?>\\n<resources>\\n</resources>\\n';
  colors = colors.replace('</resources>', '    <color name="dshLaunchBackground">#F33F50</color>\\n</resources>');
  await writeFile(colorFile, colors);
}

for (const variant of variants) {
  const file = new URL(variant + '/styles.xml', root);
  let xml;
  try { xml = await readFile(file, 'utf8'); } catch { continue; }

  const styleMatch = xml.match(/<style\\s+name="AppTheme\\.NoActionBarLaunch"[^>]*>[\\s\\S]*?<\\/style>/);
  if (!styleMatch) {
    console.warn('Launch theme not found in', variant, '- left unchanged');
    continue;
  }

  let style = styleMatch[0];
  const ensureItem = (name, value) => {
    const re = new RegExp('<item\\\\s+name="' + name.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&') + '"[^>]*>[\\s\\S]*?<\\/item>');
    if (re.test(style)) style = style.replace(re, '<item name="' + name + '">' + value + '</item>');
    else style = style.replace('</style>', '        <item name="' + name + '">' + value + '</item>\\n    </style>');
  };

  if (variant === 'values') {
    ensureItem('android:windowBackground', '@color/dshLaunchBackground');
    ensureItem('android:statusBarColor', '@color/dshLaunchBackground');
    ensureItem('android:navigationBarColor', '@color/dshLaunchBackground');
  } else {
    ensureItem('windowSplashScreenBackground', '@color/dshLaunchBackground');
    ensureItem('postSplashScreenTheme', '@style/AppTheme.NoActionBar');
  }
  xml = xml.replace(styleMatch[0], style);
  await writeFile(file, xml);
  console.log('Patched DSH coral launch theme:', variant);
}
