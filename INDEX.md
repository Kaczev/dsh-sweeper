# 对话清扫导航

- [README.md](README.md)：设置入口、默认规则、计时和存储限制。
- [src/host.js](src/host.js)：Host 生命周期、后台心跳、设置接口与手动删除接口。
- [src/policy.js](src/policy.js) 与 [src/sweeper.js](src/sweeper.js)：绝对截止时间、持久化时钟、扫描与统计。
- [src/runtime.js](src/runtime.js)：当前 DSH 工作区、会话和本地存储的兼容层。
- [src/client.js](src/client.js)：插件配置页、统计图、标题栏及侧栏删除入口和确认框。
- [test/sweeper.test.js](test/sweeper.test.js) 与 [test/runtime.test.js](test/runtime.test.js)：截止时刻、设置协议、统计及本地删除保护的测试。
- [test/client.test.js](test/client.test.js)：手动删除确认、主对话保护、设置重试和轮询恢复测试。
- [docs/design/config-preview.html](docs/design/config-preview.html)：模拟数据布局预览；[图标](docs/design/sweeper-icon.svg) 为插件实际使用的资源。
