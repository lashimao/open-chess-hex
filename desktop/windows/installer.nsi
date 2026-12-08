Unicode true
Name "Open Chess Hex"
OutFile "${ARTIFACT}"
InstallDir "$LOCALAPPDATA\Programs\OpenChessHex"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "chess.ico"
VIProductVersion "0.13.1.6"
VIAddVersionKey "ProductName" "Open Chess Hex"
VIAddVersionKey "FileDescription" "Open Chess Hex Setup"
VIAddVersionKey "FileVersion" "0.13.1-hex.6"
VIAddVersionKey "LegalCopyright" "Open Chess and Stockfish contributors"

Page directory
Page instfiles

Section
  SetShellVarContext current
  SetOverwrite try
  SetOutPath "$INSTDIR\versions\${RELEASE}"
  File /r "${PAYLOAD}/*"
  CreateShortcut "$DESKTOP\Open Chess - 国际象棋.lnk" "$OUTDIR\pythonw.exe" '-B "$OUTDIR\launch.pyw" --profile "$INSTDIR\profile"' "$OUTDIR\chess.ico" 0
  CreateDirectory "$SMPROGRAMS\Open Chess Hex"
  CreateShortcut "$SMPROGRAMS\Open Chess Hex\Open Chess Hex.lnk" "$OUTDIR\pythonw.exe" '-B "$OUTDIR\launch.pyw" --profile "$INSTDIR\profile"' "$OUTDIR\chess.ico" 0
SectionEnd
