import { registerHooks } from 'node:module';

export function resolveProjectImports() {
  registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.includes('/src/app/') && specifier.startsWith('@/')) {
        return next(new URL('../src/app/' + specifier.slice(2) + '.ts', import.meta.url).href, context);
      }
      if (context.parentURL?.includes('/src/app/') && specifier.startsWith('./') && !specifier.endsWith('.ts')) {
        return next(specifier + '.ts', context);
      }
      return next(specifier, context);
    },
  });
}
