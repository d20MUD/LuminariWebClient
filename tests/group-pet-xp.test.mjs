import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const source = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8')
const ast = ts.createSourceFile('App.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
const functions = ast.statements.filter(ts.isFunctionDeclaration).map((node) => node.getText(ast).replace('export default ', '')).filter((text) => !text.includes('import.meta')).join('\n')
const context = vm.createContext({})
vm.runInContext(ts.transpile(functions, { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React }), context)

test('group displays banked pet XP, including amounts beyond the next level cost', () => {
  for (const [xp, percent] of [[0, 0], [500, 50], [2500, 100]]) {
    const [member] = context.parseGroupMembers([{ NAME: 'mercenary', PET_XP: String(xp), PET_XP_MAX: '1000', PET_XP_TNL: '0', PET_XP_BANKING: '1' }])
    const resource = member.resources.find((item) => item.id === 'pet-xp')
    assert.equal(resource.percentage, percent)
    assert.equal(resource.valueText, `${xp.toLocaleString()} banked / 1,000 next level`)
    assert.equal(member.unknownFieldsText, undefined)
  }
})

test('ordinary pet progress and old server data retain their existing behavior', () => {
  const [member] = context.parseGroupMembers([{ NAME: 'pet', PET_XP_TNL: '500', PET_XP_MAX: '1000' }])
  assert.equal(member.resources[0].valueText, '500 TNL')
  assert.equal(member.resources[0].percentage, 50)
  assert.equal(context.buildGroupPetExperienceResource('0', '0'), null)
})
