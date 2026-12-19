const isOvokDocsFile = (file) => file.includes('/docs/ovok-docs/')
const quote = (files) => files.map((file) => `'${file}'`).join(' ')

export default {
  '**/package.json': 'sort-package-json',
  '*.{md,mdx,yml,json}': 'prettier --write',
  '*.{js,jsx,ts,tsx}': (files) => {
    const commands = []
    const lintable = files.filter((file) => !isOvokDocsFile(file))

    if (lintable.length) {
      commands.push(
        `eslint --flag v10_config_lookup_from_file --cache --fix ${quote(lintable)}`,
      )
    }

    commands.push(`prettier --write ${quote(files)}`)

    return commands
  },
}
