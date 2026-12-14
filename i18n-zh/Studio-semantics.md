# Studio 原生语义核对记录

本地镜像 `syson-zh:studio-v6.2`

## 先看一组对照

打开 `Drive Batmobile`，沿着 scanEnvironment 往下看。模型中有独立的决策节点，两条转移的守卫分别比较 safe 和 alert，然后到同一个合并节点。再打开 `ControlNodeTest`，F 同样有两条出边，类型却是分叉。普通动作也可能有两条出边。读图时先看卡片上的类型，再读出边条件。

依据为 [OMG SysML 2.0 Part 1](https://www.omg.org/spec/SysML/2.0/Language/PDF) 的控制节点、转移、验证成员定义，尤其是第 440–441 页对转移参数和触发动作的说明。Studio 采用自己的卡片、中文标签和连线路由。

## 哪些信息由模型决定

| 检查点 | 当前取值和限制 |
|---|---|
| 类型与名称 | 优先读取模型元类和声明名称。保留名称前缀。无名对象用类型和短标识区分。普通依赖不能确定根需求，验证用例内的动作仍是动作。 |
| 分支与汇合 | 仅 DecisionNode、MergeNode、ForkNode、JoinNode 获得相应控制标签。移除按出度添加的问号。显示的出边数只在本图有效。 |
| 起止和成败 | 度数只参与排版。不从文字和连线数量推断成功、失败或补齐缺失出口。标准库 start、done 需匹配当前版本 Actions 或 UseCases 中的类型与外部 ID。 |
| 顺序 | 使用 Succession、SuccessionAsUsage、TransitionUsage。转移内部的接续不重复画。FlowUsage、Dependency、分配及图形辅助线不能建立执行先后。 |
| 条件与效果 | 按 TransitionFeatureMembership 读取触发、守卫、效果。转移的载荷参数按触发动作的载荷参数取有效名。保留 false 和 0。未知表达式标明类型，无法解析的引用给出提示。 |
| 结构与归属 | 包依据所属关系。部件泳道采用动作指向部件的显式分配，无法据此断定运行时执行者。图形连线和嵌套投影不充当业务流程。 |
| 需求与验证 | 拆分直接关联和经分配部件关联的需求。原生验证沿验证用例、ObjectiveMembership、RequirementVerificationMembership 读取。普通依赖不构成验证或满足证明。 |
| 阅读辅助 | 轨道、折叠分组、边汇总及顺序均为 Studio 布局。分组不能证明存在子流程或所有路径可达。颜色不表达执行优先级。 |

## 跨模型验证

自带样例取自 Eclipse SysON 的 Batmobile 模板。另将 [SysML v2 开源参考示例](https://github.com/Systems-Modeling/SysML-v2-Release/tree/master/sysml/src/examples) 的四份 SysON 仓库快照导入独立项目「SysML v2 · 开源示例验证」。本地版本为 SysON `422121fd4baee99916158018ececf15dca67600a`，文件在 `backend/application/syson-sysml-serializer/src/test/resources/testcases/ReferenceImplementation/examples/`。

| 示例 | 核对结果 |
|---|---|
| Batmobile | Drive Batmobile 有 8 个节点、8 条顺序关系，包含真实决策、合并和两个标准库引用。ActivateRocketBooster 有 4 个节点、3 条顺序关系。 |
| ControlNodeTest | 7 个节点、7 条顺序关系，J 汇合、F 分叉、M 合并。 |
| `DecisionTest` | 5 个节点、8 条顺序关系，两个决策、回路及 true、false 守卫。 |
| `SimpleVehicleModel` | 4 个行为投影。检查车辆启动的接收动作、点火条件、制动踏板条件和发送效果。 |
| `Flashlight` | 包内结构可查看，未用部件和端口连线拼出流程。 |

## 复核与边界

在仓库根目录运行 `node i18n-zh/check-native.mjs` 可执行不依赖模型的单元检查。准备以下公开示例后，运行 `node i18n-zh/check-native.mjs <样例目录>` 执行布局和端点核对。

- 从 Batmobile 模板创建项目并导出为 `bat.zip`。将同版本的 SysON REST 元素数组保存为 `bat.json`。
- 在另一项目中导入上表其余四个示例的源文件，导出为 `open.zip`。将同版本的 REST 元素数组保存为 `sem.json`。数组至少应包含所有接续和转移元素。测试通过元素 ID 对齐，不能混用其他项目或版本的快照。

检查按每个行为的三种泳道、两种折叠状态、两种方向运行，共 96 组。核对关系元类、端点、控制节点展开和路由，另检查无泳道展开时的标签碰撞。包层级、流程和元素类型的回归入口见[部署说明](Studio.md)。

「行为投影」只读。原生图缺少直接所属接续或转移时，Studio 优先批量读取 SysON 元模型计算的端点，缺失时通过原生 REST 单独读取，在浏览器组图。无法确定端点的关系计入未解析数。复杂表达式、复合端口链、多端关系和跨版本库引用仍需核对原生模型。当前检查未覆盖所有 SysML 元类、任意布局或模拟执行。
