Unicode true
Name "海克斯国际象棋"
OutFile "${ARTIFACT}"
InstallDir "$LOCALAPPDATA\Programs\OpenChessHex"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "chess.ico"
VIProductVersion "0.13.1.7"
VIAddVersionKey "ProductName" "海克斯国际象棋"
VIAddVersionKey "FileDescription" "海克斯国际象棋安装程序"
VIAddVersionKey "FileVersion" "0.13.1-hex.7"
VIAddVersionKey "LegalCopyright" "Open Chess and Stockfish contributors"

Page directory
Page instfiles

Section
  SetShellVarContext current
  SetOverwrite try
  SetOutPath "$INSTDIR\versions\${RELEASE}"
  File /r "${PAYLOAD}/*"
  CreateShortcut "$DESKTOP\海克斯国际象棋.lnk" "$OUTDIR\pythonw.exe" '-B "$OUTDIR\launch.pyw" --profile "$INSTDIR\profile"' "$OUTDIR\chess.ico" 0
  CreateDirectory "$SMPROGRAMS\海克斯国际象棋"
  CreateShortcut "$SMPROGRAMS\海克斯国际象棋\海克斯国际象棋.lnk" "$OUTDIR\pythonw.exe" '-B "$OUTDIR\launch.pyw" --profile "$INSTDIR\profile"' "$OUTDIR\chess.ico" 0
SectionEnd
