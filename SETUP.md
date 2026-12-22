# AgentMemory 接入配置

本插件通过 `mcp.json` 把上游的 **AgentMemory standalone MCP 服务**声明为 AGH 连接。
该服务用 **stdio** 协议在本机运行，**不需要填写 URL，也不需要 API Key**：
上游 npm 包 `@agentmemory/mcp` 只是一层薄外壳，它把连接转发到本机的
`@agentmemory/agentmemory` 守护进程入口。

## 1. 要填的是什么

`mcp.json` 已经写好上游 README 的启动命令，安装后一般无需改动：

```json
{
  "mcpServers": {
    "agentmemory": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@agentmemory/mcp"]
    }
  }
}
```

- **没有 URL**：这是本机 stdio 服务，不是远程 HTTP 端点。
- **没有 API Key**：AgentMemory 不提供托管账号，也不需要令牌；不要把任何真实凭据
  写进本文件。
- **`command` / `args`**：保持 `npx` + `["-y", "@agentmemory/mcp"]` 即可。首次连接时
  `npx` 会联网安装该包及其依赖 `@agentmemory/agentmemory`。
- **已经全局安装过 `@agentmemory/agentmemory`** 时，也可以直接在 AGH 的 Connections（MCP）
  里把启动命令改成该包自己的入口，效果与上游 README 中的
  `npx -y @agentmemory/agentmemory@latest mcp` 相同。

工具面相关环境变量（在 AGH 启动环境里设置，不写进 `mcp.json`）：

| 变量 | 作用 |
| --- | --- |
| 不设置 | 守护进程默认宣告 48 个工具 |
| `AGENTMEMORY_TOOLS=core` | 只暴露 9 个常用工具 |
| `AGENTMEMORY_TOOLS=all` + `AGENTMEMORY_SLOTS=true` | 全部 54 个工具 |
| `AGENTMEMORY_FORCE_PROXY=1` | 拿不到守护进程确认响应时直接失败，而不是走回退路径 |

改完这些变量需要重启守护进程并重新连接才会生效。

## 2. 在哪里改

- 本包内的 `mcp.json`：安装前的声明来源，随插件包一起发布。
- 安装后：在 AGH 的 **Connections（MCP）** 里编辑 `agentmemory` 连接，改启动命令、
  参数或环境变量；改完需要重新审查并启用，旧定义的启用状态不会顺延。
- 容器或 CI：直接把上表的变量导出到启动 AGH 的环境里，不必改文件。

## 3. 需要预先准备什么（不是 Key）

- **Node.js 20 或更高版本**（自带 `npx`）。确认：

  ```bash
  node --version
  npx --version
  ```

- `npx` 不在 `PATH` 时，插件自带的只读工具 `agentmemory_connection_status` 会显示
  「PATH 中的 npx: 未找到」，并按第 1 节给出替代写法。
- 想与其他代理**共享同一份记忆**时，另外在一个终端启动守护进程：

  ```bash
  npx -y @agentmemory/agentmemory@latest
  ```

  两端使用同一个项目名，连接才能看到同一批记录。AgentMemory 没有自助注册页面，
  也不签发令牌，因此本插件不需要任何账号流程。

## 4. 启用顺序与排错

1. 先跑一次只读工具 `agentmemory_connection_status`：它会报告声明的启动命令、
   PATH 中的 `node` / `npx`、本机 `@agentmemory/agentmemory` 能否解析，以及当前
   `AGENTMEMORY_*` 档位。加 `{"includePaths": true}` 可以看到被检查的 PATH 目录。
2. 在 **Connections（MCP）** 里做连接测试；测试成功不会自动启用，需要再手动启用。
3. 本地沙箱默认 `strict` 会阻断网络；`npx` 首次运行需要下载包，此时需要显式选择
   允许网络的沙箱档位，并在测试中确认。
4. 失败时先区分两类原因：
   - **依赖没装好**：状态工具显示 `npx` 存在但连接仍失败，先在本机跑一次
     `npx -y @agentmemory/mcp` 看是否打印
     `Failed to load standalone entrypoint from @agentmemory/agentmemory.`；
     这是上游给出的安装提示，按提示执行 `npm i -g @agentmemory/agentmemory`。
   - **网络不可达 / 守护进程没起**：状态工具显示依赖已就位但仍连不上，检查沙箱
     网络档位、是否能访问 npm registry，以及共享场景下守护进程是否在运行。
5. 连接成功后，`tools/list` 会出现服务端宣告的记忆工具；支持 MCP Skills 扩展的客户端
   还能通过 `skills/list` 看到上游 18 个技能。

## 5. 本插件不做什么

- 不复制、不伪造服务端的记忆工具，它们由 MCP 连接启用后由服务端自己注册。
- 不实现自动会话捕获——那需要原生集成或 hooks，不在社区插件可表达的范围内；
  本插件以 `agentmemory-memory` 技能说明显式读写约定替代。
- 不发起任何网络请求，也不在安装期执行上游代码。
