import { readFile, writeFile, mkdir } from 'node:fs/promises';

const root = new URL('../android/app/src/main/res/', import.meta.url);
const valuesDir = new URL('values/', root);
await mkdir(valuesDir, { recursive: true });

const colorFile = new URL('values/colors.xml', root);
let colors;
try {
  colors = await readFile(colorFile, 'utf8');
} catch {
  colors = '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n</resources>\n';
}
if (!colors.includes('name="dshLaunchBackground"')) {
  colors = colors.replace('</resources>', '    <color name="dshLaunchBackground">#F33F50</color>\n</resources>');
  await writeFile(colorFile, colors);
}

for (const variant of ['values', 'values-v31']) {
  const file = new URL(variant + '/styles.xml', root);
  let xml;
  try {
    xml = await readFile(file, 'utf8');
  } catch {
    console.log('No styles.xml in', variant, '- skipped');
    continue;
  }

  const match = xml.match(/<style\s+name="AppTheme\.NoActionBarLaunch"[^>]*>[\s\S]*?<\/style>/);
  if (!match) {
    console.warn('AppTheme.NoActionBarLaunch not found in', variant);
    continue;
  }

  let style = match[0];
  function setItem(name, value) {
    const itemPattern = new RegExp('<item\\s+name="' + name + '"[^>]*>[\\s\\S]*?<\\/item>');
    const item = '<item name="' + name + '">' + value + '</item>';
    if (itemPattern.test(style)) style = style.replace(itemPattern, item);
    else style = style.replace('</style>', '        ' + item + '\n    </style>');
  }

  if (variant === 'values') {
    setItem('windowSplashScreenBackground', '@color/dshLaunchBackground');
    setItem('android:windowBackground', '@color/dshLaunchBackground');
    setItem('android:statusBarColor', '@color/dshLaunchBackground');
    setItem('android:navigationBarColor', '@color/dshLaunchBackground');
  } else {
    setItem('windowSplashScreenBackground', '@color/dshLaunchBackground');
    setItem('postSplashScreenTheme', '@style/AppTheme.NoActionBar');
  }

  await writeFile(file, xml.replace(match[0], style));
  console.log('Patched immediate coral launch background:', variant);
}
