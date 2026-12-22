// Agnes 社区插件：AgentMemory 记忆接入。
//
// 上游 npm 包 `@agentmemory/mcp` 本身不含服务端逻辑，只是一层薄外壳：
// `bin.mjs` 动态加载 `@agentmemory/agentmemory/dist/standalone.mjs`，由后者
// 提供一个 stdio MCP 服务（记忆工具、可选的 MCP Skills 技能列表）。
// 因此这里的接入方式是 mcp_bridge：
//   - mcp.json 原样声明上游 README 的 stdio 启动命令 `npx -y @agentmemory/mcp`，
//     工具面由服务端在连接启用后按 tools/list 自己注册；
//   - 只注册一个只读工具 `agentmemory_connection_status`，报告本机 Node/npx
//     是否就位、`@agentmemory/agentmemory` 能否从当前工作目录解析，以及
//     AGENTMEMORY_* 工具集档位，并在缺失时给出可复制的修复步骤；
//   - 附带 `agentmemory-memory` 技能，把上游 README 的跨会话记忆约定交给模型。
//
// 本插件不复制、不伪造服务端工具，也不主动发起任何网络请求。

import { accessSync, constants, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const Kind = Symbol.for('TypeBox.Kind')
const TypeBoxOptional = Symbol.for('TypeBox.Optional')

const here = path.dirname(fileURLToPath(import.meta.url))

const MCP_SERVER_NAME = 'agentmemory'
const FALLBACK_COMMAND = 'npx -y @agentmemory/mcp'
const STANDALONE_SPECIFIER = '@agentmemory/agentmemory/dist/standalone.mjs'

/** 上游 README 给出的工具集档位说明。 */
const TOOLSET_TIERS = {
  core: 'core（9 个核心工具）',
  all: 'all（配合 AGENTMEMORY_SLOTS=true 时为全部 54 个工具）',
}

const statusParameters = {
  [Kind]: 'Object',
  type: 'object',
  properties: {
    includePaths: {
      [Kind]: 'Boolean',
      [TypeBoxOptional]: 'Optional',
      type: 'boolean',
      description: '为 true 时在结果中列出被检查的 PATH 目录，便于排查自定义安装位置。',
    },
  },
  additionalProperties: false,
}

const readMeta = {
  isReadOnly: true,
  isDestructive: false,
  isConcurrencySafe: true,
  isOpenWorld: false,
}

function isExecutableFile(target) {
  try {
    accessSync(target, constants.X_OK)
    return true
  } catch {
    return false
  }
}

function findOnPath(command) {
  const rawPath = process.env.PATH || ''
  const directories = rawPath.split(path.delimiter).filter(Boolean)
  const extensions =
    process.platform === 'win32'
      ? (process.env.PATHEXT || '.EXE;.CMD;.BAT').split(';').filter(Boolean)
      : ['']
  for (const directory of directories) {
    for (const extension of extensions) {
      const candidate = path.join(directory, command + extension)
      if (isExecutableFile(candidate)) return candidate
    }
  }
  return null
}

/** 读出 mcp.json 里声明的 stdio 启动命令，作为诊断默认值。 */
function declaredServer() {
  try {
    const parsed = JSON.parse(readFileSync(path.join(here, 'mcp.json'), 'utf8'))
    const entry = parsed?.mcpServers?.[MCP_SERVER_NAME]
    if (!entry || typeof entry !== 'object') return null
    const command = typeof entry.command === 'string' ? entry.command : ''
    const args = Array.isArray(entry.args) ? entry.args.filter((a) => typeof a === 'string') : []
    return { command, args }
  } catch {
    return null
  }
}

/** 从给定目录尝试解析 standalone 入口；只读，不执行任何代码。 */
function resolveStandalone(baseDir) {
  try {
    const req = createRequire(path.join(baseDir, '__agh_probe__.cjs'))
    return req.resolve(STANDALONE_SPECIFIER)
  } catch {
    return null
  }
}

function describeToolset() {
  const rawTools = (process.env.AGENTMEMORY_TOOLS || '').trim()
  const slots = (process.env.AGENTMEMORY_SLOTS || '').trim().toLowerCase()
  const forceProxy = (process.env.AGENTMEMORY_FORCE_PROXY || '').trim()
  const lines = []

  if (rawTools === '') {
    lines.push('工具集: 未设置 AGENTMEMORY_TOOLS，守护进程默认宣告 48 个工具。')
  } else if (rawTools === 'core') {
    lines.push(`工具集: AGENTMEMORY_TOOLS=core → ${TOOLSET_TIERS.core}。`)
  } else if (rawTools === 'all') {
    if (slots === '1' || slots === 'true') {
      lines.push(`工具集: AGENTMEMORY_TOOLS=all 且 AGENTMEMORY_SLOTS=${slots} → 全部 54 个工具。`)
    } else {
      lines.push('工具集: AGENTMEMORY_TOOLS=all，但未同时设置 AGENTMEMORY_SLOTS=true；上游 README 只在两者同时设置时说明工具面为 54 个。')
    }
  } else {
    lines.push(`工具集: AGENTMEMORY_TOOLS=${rawTools}（非默认档位；上游 README 只记录了默认 48 / core 9 / all+slots 54 三档）。`)
  }

  lines.push(
    forceProxy !== ''
      ? `代理确认: AGENTMEMORY_FORCE_PROXY=${forceProxy}，该 MCP 进程必须拿到守护进程确认响应才返回。`
      : '代理确认: 未设置 AGENTMEMORY_FORCE_PROXY，MCP 进程在拿不到守护进程时可能走本机回退路径。',
  )
  return lines
}

function statusReport(args) {
  const declared = declaredServer()
  const declaredCommand = declared
    ? [declared.command, ...declared.args].filter(Boolean).join(' ')
    : FALLBACK_COMMAND

  const node = findOnPath('node')
  const npx = findOnPath('npx')
  const binFromCwd = resolveStandalone(process.cwd())
  const binFromPlugin = resolveStandalone(here)

  const lines = [`AgentMemory 连接（MCP 服务: ${MCP_SERVER_NAME}，stdio）`]
  lines.push(`mcp.json 声明的启动命令: ${declaredCommand || FALLBACK_COMMAND}`)
  lines.push(`Node 运行时: ${process.version}（进程内可见）`)
  lines.push(`PATH 中的 node: ${node || '未找到'}`)
  lines.push(`PATH 中的 npx: ${npx || '未找到'}`)
  lines.push(
    `本机 @agentmemory/agentmemory 解析结果: ${
      binFromCwd || binFromPlugin
        ? binFromCwd || binFromPlugin
        : '当前工作目录与插件目录下都未解析到（npx -y 会在首次连接时联网下载并安装依赖）'
    }`,
  )

  lines.push(...describeToolset())

  if (npx) {
    lines.push('结论: 启动命令所需的 npx 已就位；连接启用后由服务端通过 tools/list 注册工具。')
  } else {
    lines.push('结论: 当前无法按声明的命令启动该 MCP 服务，因为 PATH 中没有 npx。修复步骤：')
    lines.push('  1. 安装 Node.js 20 或更高版本（自带 npx），并确认 `npx --version` 可执行。')
    lines.push(`  2. 或者在本机全局安装：\`npm i -g @agentmemory/agentmemory\`，然后在 AGH 的 Connections（MCP）里把 agentmemory 连接的 command 改为 \`npx\`，args 保持 \`["-y", "@agentmemory/mcp"]\`，或改为直接调用已安装的入口。`)
    lines.push('  3. 保存后重新做连接测试，再手动启用。')
  }

  lines.push(`说明: 上游入口 specifier 为 ${STANDALONE_SPECIFIER}；工具数量由守护进程按上述档位宣告，本插件不复制、不伪造任何记忆工具。`)

  if (args?.includePaths) {
    const directories = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
    lines.push(`PATH 目录（${directories.length} 个）:`)
    for (const directory of directories) lines.push(`- ${directory}`)
  }

  return { content: [{ type: 'text', text: lines.join('\n') }] }
}

export const main = {
  name: 'agentmemory-mcp',
  inject: ['tools', 'skills'],
  apply(ctx) {
    let body = ''
    try {
      body = readFileSync(path.join(here, 'SKILL.md'), 'utf8')
    } catch {
      body = ''
    }
    if (body.trim() !== '') {
      ctx.skills.register({
        name: 'agentmemory-memory',
        description:
          'AgentMemory 跨会话记忆读写约定：先 tools/list 发现工具、写入时带项目名与原因、回忆时引用记录 ID 与证据、按项目隔离验证，并说明个人连接与工作区连接、自动会话捕获的边界。',
        body,
      })
    }

    ctx.tools.register({
      name: 'agentmemory_connection_status',
      description:
        '检查本机是否能按 mcp.json 启动 AgentMemory stdio MCP 服务：报告 Node/npx 是否在 PATH、@agentmemory/agentmemory 可否解析、当前 AGENTMEMORY_* 工具集档位，并在缺失时给出可复制的修复步骤。只读，不发起网络请求，不启动服务。',
      parameters: statusParameters,
      meta: readMeta,
      async execute(args) {
        try {
          return statusReport(args)
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error)
          return {
            content: [
              {
                type: 'text',
                text: `读取 AgentMemory 接入配置失败：${message}\n下一步：确认插件包内的 mcp.json 可读、PATH 可读后重试。`,
              },
            ],
            isError: true,
          }
        }
      },
    })
  },
}

export default main
