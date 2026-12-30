import fs from 'fs-extra';
import path from 'path';
import { optimize } from 'svgo';
import { load } from 'cheerio';
import { listIconFiles, toPascalCase, type IconFile } from './utils.js';
import { type SvgToFontOptions } from './index.js';

/**
 * Generate Icon SVG Path Source
 * <font-name>.json
 */
export async function generateIconsSource(options: SvgToFontOptions = {}){
  const icons = listIconFiles(options.src);
  const data = await buildPathsObject(icons, options);
  const outPath = path.join(options.dist, `${options.fontName}.json`);
  await fs.outputFile(outPath, `{${data}\n}`);
  return outPath;
}

/**
 * Loads SVG file for each icon, extracts path strings `d="path-string"`,
 * and constructs map of icon name to array of path strings.
 * @param {array} files
 */
async function buildPathsObject(files: IconFile[], options: SvgToFontOptions = {}) {
  const svgoOptions = options.svgoOptions || {};
  return Promise.all(
    files.map(async ({ filePath, name }) => {
      const svg = fs.readFileSync(filePath, 'utf-8');
      const pathStrings = optimize(svg, {
        path: filePath,
        ...svgoOptions,
        plugins: [
          'convertTransform',
          ...(svgoOptions.plugins || [])
          // 'convertShapeToPath'
        ],
      });
      const str: string[] = (pathStrings.data.match(/ d="[^"]+"/g) || []).map(s => s.slice(3));
      return `\n"${name}": [${str.join(',\n')}]`;
    }),
  );
}

/** The size of the drawing area of an icon, from the source file because `svgoOptions` can remove the `viewBox`. */
function getViewBox(svg: string) {
  const root = load(svg, { xmlMode: true })('svg').first();
  const viewBox = root.attr('viewBox');
  if (viewBox) return viewBox.trim().split(/[\s,]+/).join(' ');
  const [width, height] = [root.attr('width'), root.attr('height')].map((size) => /^[\d.]+(px)?$/.test(size) && parseFloat(size));
  return width && height ? `0 0 ${width} ${height}` : '0 0 20 20';
}

const reactSource = (name: string, size: string, fontName: string, viewBox: string, source: string) => `import React from 'react';
export const ${name} = props => (
  <svg viewBox="${viewBox}" ${size ? `width="${size}" height="${size}"` : ''} {...props} className={\`${fontName} \${props.className ? props.className : ''}\`}>${source}</svg>
);
`;

const reactTypeSource = (name: string) => `import React from 'react';
export declare const ${name}: (props: React.SVGProps<SVGSVGElement>) => JSX.Element;
`;

/**
 * Generate React Icon
 * <font-name>.json
 */
export async function generateReactIcons(options: SvgToFontOptions = {}) {
  const icons = listIconFiles(options.src);
  const data = await outputReactFile(icons, options);
  const outPath = path.join(options.dist, 'react', 'index.js');
  fs.outputFileSync(outPath, data.join('\n'));
  fs.outputFileSync(outPath.replace(/\.js$/, '.d.ts'), data.join('\n'));
  return outPath;
}

async function outputReactFile(files: IconFile[], options: SvgToFontOptions = {}) {
  const svgoOptions = options.svgoOptions || {};
  const fontSizeOpt = typeof options.css === 'object' && options.css.fontSize
  const fontSize = typeof fontSizeOpt === 'boolean' ? (fontSizeOpt === true ? '16px' : '') : fontSizeOpt;
  const fontName = options.classNamePrefix || options.fontName
  return Promise.all(
    files.map(async ({ filePath, name: iconName }) => {
      let name = toPascalCase(iconName);
      if (/^[rR]eact$/.test(name)) {
        name = name + toPascalCase(fontName);
      }
      const svg = fs.readFileSync(filePath, 'utf-8');
      const pathData = optimize(svg, {
        path: filePath,
        ...svgoOptions,
        plugins: [
          'removeXMLNS',
          'removeEmptyAttrs',
          'convertTransform',
          // 'convertShapeToPath',
          // 'removeViewBox'
          ...(svgoOptions.plugins || [])
        ]
      });
      const str: string[] = (pathData.data.match(/ d="[^"]+"/g) || []).map(s => s.slice(3));
      const outDistPath = path.join(options.dist, 'react', `${name}.js`);
      const pathStrings = str.map((d, i) => `<path d=${d} fillRule="evenodd" />`);
      const comName = isNaN(Number(name.charAt(0))) ? name : toPascalCase(fontName) + name;
      fs.outputFileSync(outDistPath, reactSource(comName, fontSize, fontName, getViewBox(svg), pathStrings.join(',\n')));
      fs.outputFileSync(outDistPath.replace(/\.js$/, '.d.ts'), reactTypeSource(comName));
      return `export * from './${name}';`;
    }),
  );
}

const reactNativeSource = (name: string, fontName: string, defaultSize: number, iconMap: Map<string,string>) => `import { Text } from 'react-native';

const icons = ${JSON.stringify(Object.fromEntries(iconMap))};

export const ${name} = ({iconName, ...rest}) => {
  return (<Text style={{fontFamily: '${fontName}', fontSize: ${defaultSize}, color: '#000000', ...rest}}>
    {icons[iconName]}
  </Text>);
};
`;

const reactNativeTypeSource = (name: string, iconMap: Map<string, string>) => `import { TextStyle } from 'react-native';

export type ${name}IconNames = ${[...iconMap.keys()].reduce((acc, key, index) => {
  if (index === 0) {
    acc = `'${key}'`
  } else {
    acc += ` | '${key}'`
  }
  return acc;
}, `${'string'}`)}

export interface ${name}Props extends Omit<TextStyle, 'fontFamily' | 'fontStyle' | 'fontWeight'> {
  iconName: ${name}IconNames
}

export declare const ${name}: (props: ${name}Props) => JSX.Element;
`;

/**
 * Generate ReactNative Icon
 * <font-name>.json
 */
export function generateReactNativeIcons(options: SvgToFontOptions = {}, unicodeObject: Record<string, string>) {
  const icons = listIconFiles(options.src);
  outputReactNativeFile(icons, options, unicodeObject);
}

function outputReactNativeFile(files: IconFile[], options: SvgToFontOptions = {}, unicodeObject: Record<string, string>) {
  const fontSizeOpt = typeof options.css === 'object' && options.css.fontSize;
  const fontSize = typeof fontSizeOpt === 'string' ? parseInt(fontSizeOpt) : 16;
  const fontName = options.classNamePrefix || options.fontName
  const iconMap = new Map<string, string>();
  files.map(({ name }) => {
    iconMap.set(name, unicodeObject[name])
  });
  const outDistPath = path.join(options.dist, 'reactNative', `${fontName}.jsx`);
  let comName = fontName;
  // Names like `my-icons` or `24icons` are fine for a font, but not for an export
  if (!/^[A-Za-z_$][\w$]*$/.test(fontName)) comName = toPascalCase(fontName).replace(/^\d/, '_$&');
  fs.outputFileSync(outDistPath, reactNativeSource(comName, options.fontName, fontSize, iconMap));
  fs.outputFileSync(outDistPath.replace(/\.jsx$/, '.d.ts'), reactNativeTypeSource(comName, iconMap));
}

/**
 * Generate Vue Icon
 * <font-name>.json
 */
export async function generateVueIcons(options: SvgToFontOptions = {}) {
  const icons = listIconFiles(options.src);
  const data = await outputVueFile(icons, options);
  const outPath = path.join(options.dist, 'vue', 'index.js');
  fs.outputFileSync(outPath, data.join('\n'));
  fs.outputFileSync(outPath.replace(/\.js$/, '.d.ts'), data.join('\n'));
  return outPath;
}

async function outputVueFile(files: IconFile[], options: SvgToFontOptions = {}) {
  const svgoOptions = options.svgoOptions || {};
  const fontSizeOpt = typeof options.css === 'object' && options.css.fontSize
  const fontSize = typeof fontSizeOpt === 'boolean' ? (fontSizeOpt === true ? '16px' : '') : fontSizeOpt;
  const fontName = options.classNamePrefix || options.fontName
  return Promise.all(
    files.map(async ({ filePath, name: iconName }) => {
      let name = toPascalCase(iconName);
      if (/^[vV]ue$/.test(name)) {
        name = name + toPascalCase(fontName);
      }
      const svg = fs.readFileSync(filePath, 'utf-8');
      const pathData = optimize(svg, {
        path: filePath,
        ...svgoOptions,
        plugins: [
          'removeXMLNS',
          'removeEmptyAttrs',
          'convertTransform',
          // 'convertShapeToPath',
          // 'removeViewBox'
          ...(svgoOptions.plugins || [])
        ]
      });
      const str: string[] = (pathData.data.match(/ d="[^"]+"/g) || []).map(s => s.slice(3));
      const outDistPath = path.join(options.dist, 'vue', `${name}.js`);
      const pathStrings = str.map((d, i) => `<path d=${d} fill-rule="evenodd" />`);
      const comName = isNaN(Number(name.charAt(0))) ? name : toPascalCase(fontName) + name;
      fs.outputFileSync(outDistPath, vueSource(comName, fontSize, fontName, getViewBox(svg), pathStrings.join(',\n')));
      fs.outputFileSync(outDistPath.replace(/\.js$/, '.d.ts'), vueTypeSource(comName));
      return `export * from './${name}';`;
    }),
  );
}

const vueSource = (name: string, size: string, fontName: string, viewBox: string, source: string) => `import { defineComponent, h } from 'vue';

export const ${name} = defineComponent({
  name: '${name}',
  props: {
    class: {
      type: String,
      default: ''
    }
  },
  setup(props, { attrs }) {
    return () => h(
      'svg',
      {
        viewBox: '${viewBox}',
        ${size ? `width: '${size}', height: '${size}',` : ''}
        class: \`${fontName} \${props.class}\`,
        ...attrs
      },
      [
        ${source
            .split('\n')
            .filter(Boolean)
            .map(path => {
              const attrPairs = [];
              const attrRegex = /([a-zA-Z\-:]+)=("[^"]*"|'[^']*'|[^\s"']+)/g;
              let match;
              const pathContent = path.replace(/^<path\s*|\s*\/?>$/g, '');
              while ((match = attrRegex.exec(pathContent)) !== null) {
                const key = match[1];
                const value = match[2];
                attrPairs.push(`"${key}": ${value}`);
              }
              return `h('path', {${attrPairs.join(', ')}})`;
            })
            .join(',\n        ')
          }
      ]
    );
  }
});
`;

const vueTypeSource = (name: string) => `import type { DefineComponent } from 'vue';
declare const ${name}: DefineComponent<Record<string, any>>;
export { ${name} };
`;
