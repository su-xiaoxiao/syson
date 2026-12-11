$ErrorActionPreference = 'Stop'

$repo = 'e:\10-项目\2026--Ontology\20-仓库\syson'
$buildDir = 'e:\10-项目\2026--Ontology\50-临时文件\syson-zh-build'
$unpacked = Join-Path $buildDir 'unpacked'
$javac = 'D:\Java\jdk-21\bin\javac.exe'
$jar = 'D:\Java\jdk-21\bin\jar.exe'

function Convert-ToAsciiEscaped([string]$s) {
    $sb = New-Object System.Text.StringBuilder
    foreach ($ch in $s.ToCharArray()) {
        $code = [int][char]$ch
        if ($code -gt 127) {
            [void]$sb.Append(('\u{0:x4}' -f $code))
        } else {
            [void]$sb.Append($ch)
        }
    }
    return $sb.ToString()
}

Write-Host '=== 1. Compiling all localized Java sources with JDK 21 ==='
# Automatically include ALL localized main Java files (any main .java containing Chinese chars)
$gitModJava = Get-ChildItem "$repo\backend" -Recurse -File -Filter "*.java" |
    Where-Object { $_.FullName -notmatch '\\test\\' } |
    Select-String -Pattern '[\u4e00-\u9fff]' -List |
    Select-Object -ExpandProperty Path

# Also include all main Java files referencing ToolConstants or AddYourFirstElement (inlined static final Strings)
$refs = Get-ChildItem "$repo\backend" -Recurse -File -Filter "*.java" |
    Where-Object { $_.FullName -notmatch '\\test\\' } |
    Select-String -Pattern 'ToolConstants\.|AddYourFirstElement\.' -List |
    Select-Object -ExpandProperty Path
$javaFiles = @($gitModJava) + @($refs)
$javaFiles = $javaFiles | Where-Object { $_ -and (Test-Path $_) } | Sort-Object -Unique

$argFile = Join-Path $buildDir 'sources.txt'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$formattedPaths = $javaFiles | ForEach-Object { '"' + ($_ -replace '\\', '/') + '"' }
[System.IO.File]::WriteAllLines($argFile, $formattedPaths, $utf8NoBom)

$compiledDir = Join-Path $buildDir 'compiled-classes'
if (Test-Path $compiledDir) { Remove-Item -Recurse -Force $compiledDir }
New-Item -ItemType Directory -Force -Path $compiledDir | Out-Null

$cp = "$unpacked\BOOT-INF\classes;$unpacked\BOOT-INF\lib\*"
& $javac -encoding UTF-8 --release 21 -cp $cp -d $compiledDir "@$argFile"
if ($LASTEXITCODE -ne 0) { throw "javac compilation failed!" }
Write-Host "Compiled $($javaFiles.Count) Java files!"

Write-Host '=== 2. Updating compiled .class files directly inside their target BOOT-INF/lib JARs ==='
$jarMap = @{
    'org\eclipse\syson\util' = 'syson-services-2026.11.4.jar'
    'org\eclipse\syson\diagram\services' = 'syson-diagram-services-2026.11.4.jar'
    'org\eclipse\syson\form\details\view' = 'syson-form-details-view-2026.11.4.jar'
    'org\eclipse\syson\diagram\common\view' = 'syson-diagram-common-view-2026.11.4.jar'
    'org\eclipse\syson\standard\diagrams\view' = 'syson-standard-diagrams-view-2026.11.4.jar'
    'org\eclipse\syson\tree\explorer\view' = 'syson-tree-explorer-view-2026.11.4.jar'
    'org\eclipse\syson\table\requirements\view' = 'syson-table-requirements-view-2026.11.4.jar'
}

foreach ($pkgPath in $jarMap.Keys) {
    $srcPkgDir = Join-Path $compiledDir $pkgPath
    if (Test-Path $srcPkgDir) {
        $targetJar = Join-Path $unpacked "BOOT-INF\lib\$($jarMap[$pkgPath])"
        & $jar uf $targetJar -C $compiledDir $pkgPath
        if ($LASTEXITCODE -ne 0) { throw "Failed to update $($jarMap[$pkgPath])" }
        Write-Host "  Updated $($jarMap[$pkgPath]) with $pkgPath"
    }
}

# Restore original BOOT-INF/classes/org/eclipse/syson (SysONApplication.class etc.) cleanly
Push-Location $unpacked
& $jar xf "$buildDir\syson-application.jar" BOOT-INF/classes
Pop-Location

Write-Host '=== 3. Copying 15 Chinese frontend i18n JSON files into BOOT-INF/classes/i18n/en ==='
$i18nTarget = Join-Path $unpacked 'BOOT-INF\classes\i18n\en'
New-Item -ItemType Directory -Force -Path $i18nTarget | Out-Null
Copy-Item -Path "$repo\i18n-zh\i18n\en\*.json" -Destination $i18nTarget -Force

Write-Host '=== 4. Updating backend messages/sirius-web-application.properties ==='
$msgContent = @"
TREE_TOOL_EXPAND_ALL=全部展开
TREE_TOOL_COLLAPSE_ALL=全部折叠
TREE_TOOL_DOWNLOAD=下载
TREE_TOOL_NEW_OBJECT=新建对象
TREE_TOOL_NEW_REPRESENTATION=新建视图
TREE_TOOL_DUPLICATE_OBJECT=复制对象
TREE_TOOL_DUPLICATE_REPRESENTATION=复制
TREE_TOOL_UPDATE_LIBRARY=更新模型库
TREE_TOOL_REMOVE_LIBRARY=移除模型库
FILTER_SELECTION_PROVIDER_SELECT_EDGES=选择连线
FILTER_SELECTION_PROVIDER_SELECT_NODES=选择节点
FILTER_SELECTION_PROVIDER_UNSELECT_EDGES=取消选择连线
FILTER_SELECTION_PROVIDER_UNSELECT_NODES=取消选择节点
FILTER_SELECTION_PROVIDER_UNSELECT_CHILD_NODES=取消选择子节点
"@
$msgEscaped = Convert-ToAsciiEscaped $msgContent
$msgStage = Join-Path $buildDir 'msg-stage\messages'
New-Item -ItemType Directory -Force -Path $msgStage | Out-Null
Set-Content -Path "$msgStage\sirius-web-application.properties" -Value $msgEscaped -Encoding ASCII
$siriusWebAppJar = Join-Path $unpacked 'BOOT-INF\lib\sirius-web-application-2026.11.4.jar'
& $jar uf $siriusWebAppJar -C (Join-Path $buildDir 'msg-stage') messages\sirius-web-application.properties
if ($LASTEXITCODE -ne 0) { throw "Failed to update sirius-web-application.properties!" }

Write-Host '=== 4b. Updating CORE_PROPERTIES in Sirius infrastructure / emf / view-emf bundles ==='
$propPatches = @(
    @{ Jar = 'sirius-web-infrastructure-2026.11.4.jar'; Entry = 'i18n/messages.properties'; Map = @{
        'CORE_PROPERTIES=Core Properties' = 'CORE_PROPERTIES=核心属性 (Core Properties)'
        'RELATED_VIEWS_LABEL=Related Views' = 'RELATED_VIEWS_LABEL=关联视图 (Related Views)'
        'RELATED_ELEMENTS_VIEW_INCOMING_TITLE=Incoming' = 'RELATED_ELEMENTS_VIEW_INCOMING_TITLE=入向引用 (Incoming)'
        'RELATED_ELEMENTS_VIEW_CURRENT_TITLE=Current' = 'RELATED_ELEMENTS_VIEW_CURRENT_TITLE=当前层级 (Current)'
        'RELATED_ELEMENTS_VIEW_CURRENT_CATEGORY_PARENT=Parent' = 'RELATED_ELEMENTS_VIEW_CURRENT_CATEGORY_PARENT=父级元素 (Parent)'
        'RELATED_ELEMENTS_VIEW_CURRENT_CATEGORY_CHILDREN=Children' = 'RELATED_ELEMENTS_VIEW_CURRENT_CATEGORY_CHILDREN=子级元素 (Children)'
        'RELATED_ELEMENTS_VIEW_OUTGOING_TITLE=Outgoing' = 'RELATED_ELEMENTS_VIEW_OUTGOING_TITLE=出向引用 (Outgoing)'
        'BLANK_PROJECT_DESCRIPTION=Create a blank project' = 'BLANK_PROJECT_DESCRIPTION=创建空白项目'
    }},
    @{ Jar = 'sirius-components-emf-2026.11.4.jar'; Entry = 'messages/sirius-components-emf.properties'; Map = @{
        'CORE_PROPERTIES=Core Properties' = 'CORE_PROPERTIES=核心属性 (Core Properties)'
    }},
    @{ Jar = 'sirius-components-view-emf-2026.11.4.jar'; Entry = 'messages/sirius-components-view-emf.properties'; Map = @{
        'CORE_PROPERTIES=Core Properties' = 'CORE_PROPERTIES=核心属性 (Core Properties)'
        'COLLAPSE=Collapse' = 'COLLAPSE=折叠'
        'EXPAND=Expand' = 'EXPAND=展开'
    }}
)
foreach ($p in $propPatches) {
    $stage = Join-Path $buildDir ("patch-" + ($p.Jar -replace '\.jar$',''))
    if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
    New-Item -ItemType Directory -Force -Path $stage | Out-Null
    $tJar = Join-Path $unpacked "BOOT-INF\lib\$($p.Jar)"
    Push-Location $stage
    & $jar xf $tJar $p.Entry
    Pop-Location
    $entryFile = Join-Path $stage ($p.Entry -replace '/', '\')
    $txt = Get-Content -Raw -Path $entryFile -Encoding UTF8
    foreach ($k in $p.Map.Keys) {
        $txt = $txt.Replace($k, (Convert-ToAsciiEscaped $p.Map[$k]))
    }
    Set-Content -Path $entryFile -Value $txt -Encoding ASCII
    & $jar uf $tJar -C $stage ($p.Entry -replace '/', '\')
    if ($LASTEXITCODE -ne 0) { throw "Failed to patch $($p.Jar)" }
}

Write-Host '=== 5. Updating plugin.properties inside syson-sysml-metamodel-edit jar ==='
$propStage = Join-Path $buildDir 'prop-stage'
New-Item -ItemType Directory -Force -Path $propStage | Out-Null
Copy-Item -Path "$repo\backend\metamodel\syson-sysml-metamodel-edit\src\main\resources\plugin.properties" -Destination "$propStage\plugin.properties" -Force
$editJar = Join-Path $unpacked 'BOOT-INF\lib\syson-sysml-metamodel-edit-2026.11.4.jar'
& $jar uf $editJar -C $propStage plugin.properties
if ($LASTEXITCODE -ne 0) { throw "Failed to update plugin.properties in metamodel-edit jar!" }

Write-Host '=== 6. Patching workbench panel titles (Explorer, Details, etc.) in syson-frontend jar ==='
$feStage = Join-Path $buildDir 'frontend-stage'
$jsFile = Get-ChildItem "$feStage\static\assets\index-*.js" | Select-Object -First 1
$jsTxt = [System.IO.File]::ReadAllText($jsFile.FullName, $utf8NoBom)
$replacements = @(
    @('{id:`explorer`,title:`Explorer`', '{id:`explorer`,title:`模型浏览器 (Explorer)`'),
    @('{id:`views-explorer`,title:`Views`', '{id:`views-explorer`,title:`视图列表 (Views)`'),
    @('{id:`validation`,title:`Validation`', '{id:`validation`,title:`校验 (Validation)`'),
    @('{id:`search`,title:`Search`', '{id:`search`,title:`搜索 (Search)`'),
    @('{id:`details`,title:`Details`', '{id:`details`,title:`属性详情 (Details)`'),
    @('{id:`query`,title:`Query`', '{id:`query`,title:`表达式查询 (Query)`'),
    @('{id:`related-views`,title:`Related Views`', '{id:`related-views`,title:`关联视图 (Related Views)`'),
    @('{id:`related-elements`,title:`Related Elements`', '{id:`related-elements`,title:`关联元素 (Related Elements)`'),
    @('label:`Expression value`', 'label:`表达式值 (Expression value)`'),
    @('`Create Expression`', '`创建表达式 (Create Expression)`'),
    @('`Edit Expression`', '`编辑表达式 (Edit Expression)`'),
    @('`Delete Expression`', '`删除表达式 (Delete Expression)`'),
    @('`Open in Textual Editor`', '`在文本编辑器中打开 (Textual Editor)`'),
    @('`Textual Editor`', '`文本编辑器 (Textual Editor)`'),
    @('primary:`New objects from text`', 'primary:`从文本新建对象 (New objects from text)`'),
    @('`Diagrams Options`', '`视图选项 (Diagrams Options)`'),
    @('`Show Icons`', '`显示图标 (Show Icons)`'),
    @('`Show Inherited Members from Standard Libraries`', '`显示标准库继承成员 (Standard Libraries)`'),
    @('`Show Inherited Members`', '`显示继承成员 (Show Inherited Members)`')
)
foreach ($pair in $replacements) {
    $jsTxt = $jsTxt.Replace($pair[0], $pair[1])
}
[System.IO.File]::WriteAllText($jsFile.FullName, $jsTxt, $utf8NoBom)
$feJar = Join-Path $unpacked 'BOOT-INF\lib\syson-frontend-2026.11.4.jar'
# Cache-bust JS filename AND update all lazy chunks (like TextualViewEditor) so there is only ONE React instance!
$zhJsName = 'index-Cm5P28y4-zh4.js'
$zhJsPath = Join-Path "$feStage\static\assets" $zhJsName
[System.IO.File]::WriteAllText($zhJsPath, $jsTxt, $utf8NoBom)
$indexHtmlPath = Join-Path $feStage 'static\index.html'
$indexHtml = [System.IO.File]::ReadAllText($indexHtmlPath, $utf8NoBom)
$indexHtml = $indexHtml -replace 'index-Cm5P28y4(-zh\d+)?\.js', $zhJsName
[System.IO.File]::WriteAllText($indexHtmlPath, $indexHtml, $utf8NoBom)

$jarArgs = @('uf', $feJar, '-C', $feStage, "static\assets\$zhJsName", '-C', $feStage, 'static\assets\index-Cm5P28y4.js', '-C', $feStage, 'static\index.html')
Get-ChildItem "$feStage\static\assets" -Filter '*.js' | Where-Object { $_.Name -notmatch '^index-Cm5P28y4' } | ForEach-Object {
    $cTxt = [System.IO.File]::ReadAllText($_.FullName, $utf8NoBom)
    if ($cTxt -match 'index-Cm5P28y4(-zh\d+)?\.js') {
        $cTxt = $cTxt -replace 'index-Cm5P28y4(-zh\d+)?\.js', $zhJsName
        [System.IO.File]::WriteAllText($_.FullName, $cTxt, $utf8NoBom)
        $jarArgs += @('-C', $feStage, "static\assets\$($_.Name)")
    }
}
& $jar @jarArgs
if ($LASTEXITCODE -ne 0) { throw "Failed to update syson-frontend jar!" }

Write-Host '=== 7. Repacking Spring Boot Fat JAR (STORE mode for nested jars) ==='
$outJar = Join-Path $buildDir 'syson-application-zh.jar'
if (Test-Path $outJar) { Remove-Item -Force $outJar }
Push-Location $unpacked
& $jar -0cfm $outJar META-INF\MANIFEST.MF .
$jarExit = $LASTEXITCODE
Pop-Location
if ($jarExit -ne 0) { throw "Failed to repack Fat JAR!" }
Write-Host "Built $outJar ($([math]::Round((Get-Item $outJar).Length / 1MB, 1)) MB)"

Write-Host '=== 8. Building Docker image syson-zh:latest & restarting container ==='
$dockerfile = Join-Path $buildDir 'Dockerfile'
Set-Content -Path $dockerfile -Value @"
FROM eclipsesyson/syson:latest
COPY syson-application-zh.jar /syson-application.jar
"@ -Encoding ASCII

docker build -t syson-zh:latest $buildDir
if ($LASTEXITCODE -ne 0) { throw "Docker build failed!" }

Push-Location 'e:\10-项目\2026--Ontology\50-临时文件\syson'
docker compose up -d --force-recreate app
Pop-Location
Write-Host '=== syson-zh:latest rebuilt and restarted! ==='
