# tools/informe/unir_final.ps1 — documento final de la Semana 14 (Spec W14 G.7.2) y checklist (G.7.7), en DOCX y PDF.
# La carátula es la del informe de la Semana 13 (curso, docente e integrantes), abierta como solo lectura: se copia su
# primera página, el subtítulo pasa a «Documento final del proyecto – Semana 14» y se le agrega el cuerpo que genera
# tools/informe/generar_final.cjs. Word actualiza el índice y exporta el PDF.
# Uso: powershell -File tools/informe/unir_final.ps1 -Cuerpo <cuerpo.docx> -Checklist <checklist.docx>
param(
  [Parameter(Mandatory = $true)][string]$Cuerpo,
  [Parameter(Mandatory = $true)][string]$Checklist,
  [string]$Base = "docs/informe/S13_EquipoA_Informe.docx",
  [string]$Salida = "docs/informe/S14_EquipoA_Documento_Final",
  [string]$SalidaChecklist = "docs/informe/S14_EquipoA_Checklist_Ajuste_Final"
)
$ErrorActionPreference = "Stop"
$Base = (Resolve-Path $Base).Path; $Cuerpo = (Resolve-Path $Cuerpo).Path; $Checklist = (Resolve-Path $Checklist).Path
$Salida = [System.IO.Path]::GetFullPath($Salida); $SalidaChecklist = [System.IO.Path]::GetFullPath($SalidaChecklist)
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
  $doc = $word.Documents.Open($Base, $false, $true)
  # Se queda solo la carátula: todo lo que empieza en la página 2 se borra (en la copia en memoria)
  $inicio2 = $doc.GoTo(1, 1, 2).Start
  $doc.Range($inicio2, $doc.Content.End).Delete() | Out-Null
  $buscar = $doc.Content.Find
  # PowerShell 5.1 lee este archivo como ANSI: el guion largo va como [char]0x2013
  $g = [char]0x2013
  [void]$buscar.Execute("Informe del proyecto $g Semana 13", $true, $false, $false, $false, $false, $true, 0, $false, "Documento final del proyecto $g Semana 14", 2)
  # La carátula ya termina con su salto de página: el cuerpo va en un párrafo nuevo después de él
  $doc.Content.InsertParagraphAfter()
  $doc.Paragraphs.Last.Range.InsertFile($Cuerpo)
  foreach ($toc in $doc.TablesOfContents) { $toc.Update() }
  $doc.SaveAs2($Salida + ".docx", 16)
  $doc.ExportAsFixedFormat($Salida + ".pdf", 17)
  $doc.Close($false)
  $chk = $word.Documents.Open($Checklist, $false, $true)
  $chk.SaveAs2($SalidaChecklist + ".docx", 16)
  $chk.ExportAsFixedFormat($SalidaChecklist + ".pdf", 17)
  $chk.Close($false)
  "Listo: $Salida.docx/.pdf y $SalidaChecklist.docx/.pdf"
} finally {
  $word.Quit()
}
