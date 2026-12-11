$ErrorActionPreference = 'Stop'

$viewsRoot = 'e:\10-项目\2026--Ontology\20-仓库\syson\backend\views'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

# Exact string literal replacements (quoted in Java) — safe, only affects UI menu/tool labels
$replacements = @(
    # Related Elements section in diagram right-click menu
    @('.name("Related Elements")', '.name("关联元素 (Related Elements)")'),
    @('"Add existing nested elements"', '"添加已有嵌套元素 (nested)"'),
    @('"Add existing elements"', '"添加已有元素 (Add existing)"'),
    @('" (recursive)"', '"（递归 recursive）"'),
    @('"Add existing connected elements"', '"添加已连接元素 (connected)"'),

    # Core diagram right-click actions
    @('.name("Delete from Diagram")', '.name("仅从图中移除 (Delete from Diagram)")'),
    @('.name("Delete from Model")', '.name("从模型中删除 (Delete from Model)")'),
    @('.name("Delete with impact analysis")', '.name("删除并分析影响 (Impact Analysis)")'),
    @('.name("Duplicate Element")', '.name("复制元素 (Duplicate)")'),
    @('.name("Duplicate Elements")', '.name("批量复制元素 (Duplicate)")'),
    @('.name("Show content as Nested")', '.name("以嵌套形式显示 (Show as Nested)")'),
    @('.name("Show content as Tree")', '.name("以树形展开显示 (Show as Tree)")'),
    @('.name("Edit")', '.name("编辑标签 (Edit)")'),
    @('.name("Edit Dependency Label")', '.name("编辑依赖标签 (Edit Dependency)")'),
    @('.name("Edit Succession Label")', '.name("编辑顺序流标签 (Edit Succession)")'),
    @('.name("Reconnect Source")', '.name("重连起点 (Reconnect Source)")'),
    @('.name("Reconnect Target")', '.name("重连终点 (Reconnect Target)")'),
    @('.name("Redefine a nested feature")', '.name("重定义嵌套特征 (Redefine)")'),
    @('.name("Exhibit State")', '.name("展示状态 (Exhibit State)")'),

    # Custom New / Remove creation tools in right-click palette
    @('.name("New Action")', '.name("新建 动作 (Action)")'),
    @('.name("New Flow")', '.name("新建 流 (Flow)")'),
    @('.name("New Port as Receiver")', '.name("新建 接收端口 (Port as Receiver)")'),
    @('.name("New Satisfy")', '.name("新建 满足需求 (Satisfy)")'),
    @('.name("New Snapshot")', '.name("新建 快照 (Snapshot)")'),
    @('.name("New Timeslice")', '.name("新建 时间切片 (Timeslice)")'),
    @('return "New Actor";', 'return "新建 参与者 (Actor)";'),
    @('return "New Assume constraint";', 'return "新建 假设约束 (Assume constraint)";'),
    @('return "New Require constraint";', 'return "新建 必需约束 (Require constraint)";'),
    @('return "New Decision";', 'return "新建 决策节点 (Decision)";'),
    @('return "Remove Decision";', 'return "移除 决策节点 (Decision)";'),
    @('return "New Fork";', 'return "新建 分叉节点 (Fork)";'),
    @('return "Remove Fork";', 'return "移除 分叉节点 (Fork)";'),
    @('return "New Join";', 'return "新建 汇合节点 (Join)";'),
    @('return "Remove Join";', 'return "移除 汇合节点 (Join)";'),
    @('return "New Merge";', 'return "新建 合并节点 (Merge)";'),
    @('return "Remove Merge";', 'return "移除 合并节点 (Merge)";'),
    @('return "New Start Action";', 'return "新建 起始动作 (Start Action)";'),
    @('return "New Done Action";', 'return "新建 结束动作 (Done Action)";'),
    @('return "New Start State";', 'return "新建 初始状态 (Start State)";'),
    @('return "New Done State";', 'return "新建 终止状态 (Done State)";'),
    @('return "New End";', 'return "新建 端点 (End)";'),
    @('return "New Framed Concern";', 'return "新建 关注点 (Framed Concern)";'),
    @('return "New Objective";', 'return "新建 目标需求 (Objective)";'),
    @('return "New Objective Documentation";', 'return "新建 目标文档 (Objective Doc)";'),
    @('return "New Perform Action";', 'return "新建 执行动作 (Perform Action)";'),
    @('return "New Port as end";', 'return "新建 端点端口 (Port as end)";'),
    @('return "New Reference";', 'return "新建 引用 (Reference)";'),
    @('return "New Stakeholder";', 'return "新建 干系人 (Stakeholder)";'),
    @('return "New Subject";', 'return "新建 主题对象 (Subject)";'),
    @('return "Create a parallel Exhibit State associated with the existing State";', 'return "创建并行展示状态 (Parallel Exhibit State)";'),
    @('return "Create an Exhibit State associated with the existing State";', 'return "创建展示状态 (Exhibit State)";')
)

$targetFiles = Get-ChildItem "$viewsRoot\syson-diagram-common-view\src\main","$viewsRoot\syson-standard-diagrams-view\src\main" -Recurse -File -Filter "*.java"
$modifiedCount = 0

foreach ($f in $targetFiles) {
    $orig = [System.IO.File]::ReadAllText($f.FullName, $utf8NoBom)
    $curr = $orig
    foreach ($pair in $replacements) {
        if ($curr.Contains($pair[0])) {
            $curr = $curr.Replace($pair[0], $pair[1])
        }
    }
    if ($curr -ne $orig) {
        [System.IO.File]::WriteAllText($f.FullName, $curr, $utf8NoBom)
        $modifiedCount++
        Write-Host "  Patched: $($f.Name)"
    }
}

Write-Host "Total diagram menu Java files patched: $modifiedCount"
