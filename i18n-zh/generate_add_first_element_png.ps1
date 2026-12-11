$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$w = 780
$h = 340
$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
$g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit

# White background
$g.Clear([System.Drawing.Color]::White)

# Subtle rounded border
$borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(220, 224, 232), 2)
$g.DrawRectangle($borderPen, 8, 8, $w - 16, $h - 16)

# Monitor + Plus icon at top center (matching original style)
$iconColor = [System.Drawing.Color]::FromArgb(128, 126, 152)
$iconPen = New-Object System.Drawing.Pen($iconColor, 6)
$iconBrush = New-Object System.Drawing.SolidBrush($iconColor)
$cx = [int]($w / 2)
$g.DrawRectangle($iconPen, $cx - 42, 26, 84, 54)
$g.FillRectangle($iconBrush, $cx - 12, 82, 24, 12)
$g.FillRectangle($iconBrush, $cx - 26, 94, 52, 6)
# Plus sign inside monitor
$g.FillRectangle($iconBrush, $cx - 4, 39, 8, 28)
$g.FillRectangle($iconBrush, $cx - 14, 49, 28, 8)

# Text setup
$sf = New-Object System.Drawing.StringFormat
$sf.Alignment = [System.Drawing.StringAlignment]::Center

$titleBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(120, 125, 138))
$subBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(90, 96, 110))
$bodyBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(105, 110, 122))

$fontTitle = New-Object System.Drawing.Font("Microsoft YaHei UI", 24, [System.Drawing.FontStyle]::Bold)
$fontEn = New-Object System.Drawing.Font("Segoe UI", 13, [System.Drawing.FontStyle]::Regular)
$fontSub = New-Object System.Drawing.Font("Microsoft YaHei UI", 14, [System.Drawing.FontStyle]::Bold)
$fontBody = New-Object System.Drawing.Font("Microsoft YaHei UI", 12, [System.Drawing.FontStyle]::Regular)

$g.DrawString("添加您的第一个元素", $fontTitle, $titleBrush, [float]$cx, 116, $sf)
$g.DrawString("Add your first element", $fontEn, $bodyBrush, [float]$cx, 158, $sf)
$g.DrawString("立即开始建模：", $fontSub, $subBrush, [float]$cx, 194, $sf)
$g.DrawString("1. 点击创建：在画布上右键或使用工具箱直接添加 SysML v2 元素。", $fontBody, $bodyBrush, [float]$cx, 234, $sf)
$g.DrawString('2. 拖拽添加：在左侧【模型浏览器 (Explorer)】中找到元素并拖放到画布中。', $fontBody, $bodyBrush, [float]$cx, 268, $sf)

$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
$b64 = [Convert]::ToBase64String($ms.ToArray())
$g.Dispose()
$bmp.Dispose()
$ms.Dispose()

$javaPath = 'e:\10-项目\2026--Ontology\20-仓库\syson\backend\views\syson-diagram-common-view\src\main\java\org\eclipse\syson\diagram\common\view\nodes\AddYourFirstElement.java'
$javaContent = @"
/*******************************************************************************
 * Copyright (c) 2026 Obeo.
 * This program and the accompanying materials
 * are made available under the terms of the Eclipse Public License v2.0
 * which accompanies this distribution, and is available at
 * https://www.eclipse.org/legal/epl-2.0/
 *
 * SPDX-License-Identifier: EPL-2.0
 *
 * Contributors:
 *     Obeo - initial API and implementation
 *******************************************************************************/
package org.eclipse.syson.diagram.common.view.nodes;

/**
 * Base64 version of the add_your_first_element image (zh-CN bilingual).
 */
public class AddYourFirstElement {

    public static final String COLOR_NAME = "AddYourFirstElement";

    public static final String BASE64 = "data:image/png;base64,$b64";
}
"@
[System.IO.File]::WriteAllText($javaPath, $javaContent, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "Updated AddYourFirstElement.java with crisp zh-CN PNG ($($b64.Length) base64 chars)!"
