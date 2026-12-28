; Registra a Cabeceira em "Abrir com" e em Aplicativos padrão do Windows,
; sem tomar o lugar do programa que a pessoa já usa para PDF, Word etc.
!macro cabLivro EXT
  WriteRegStr SHCTX "Software\Classes\${EXT}\OpenWithProgids" "Cabeceira.Livro" ""
  WriteRegStr SHCTX "Software\Cabeceira\Capabilities\FileAssociations" "${EXT}" "Cabeceira.Livro"
!macroend
!macro cabTiraLivro EXT
  DeleteRegValue SHCTX "Software\Classes\${EXT}\OpenWithProgids" "Cabeceira.Livro"
!macroend
!macro cabTodos ACAO
  !insertmacro ${ACAO} ".pdf"
  !insertmacro ${ACAO} ".epub"
  !insertmacro ${ACAO} ".mobi"
  !insertmacro ${ACAO} ".azw3"
  !insertmacro ${ACAO} ".azw"
  !insertmacro ${ACAO} ".prc"
  !insertmacro ${ACAO} ".fb2"
  !insertmacro ${ACAO} ".docx"
  !insertmacro ${ACAO} ".txt"
  !insertmacro ${ACAO} ".cbz"
!macroend

!macro customInstall
  WriteRegStr SHCTX "Software\Classes\Cabeceira.Livro" "" "Livro"
  WriteRegStr SHCTX "Software\Classes\Cabeceira.Livro\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "Software\Classes\Cabeceira.Livro\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHCTX "Software\Cabeceira\Capabilities" "ApplicationName" "Cabeceira"
  WriteRegStr SHCTX "Software\Cabeceira\Capabilities" "ApplicationDescription" "Leitor de livros"
  !insertmacro cabTodos cabLivro
  ; o arquivo de backup é só da Cabeceira
  WriteRegStr SHCTX "Software\Classes\Cabeceira.Backup" "" "Backup da Cabeceira"
  WriteRegStr SHCTX "Software\Classes\Cabeceira.Backup\DefaultIcon" "" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr SHCTX "Software\Classes\Cabeceira.Backup\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr SHCTX "Software\Classes\.cabeceira" "" "Cabeceira.Backup"
  WriteRegStr SHCTX "Software\Cabeceira\Capabilities\FileAssociations" ".cabeceira" "Cabeceira.Backup"
  WriteRegStr SHCTX "Software\RegisteredApplications" "Cabeceira" "Software\Cabeceira\Capabilities"
  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend

!macro customUnInstall
  !insertmacro cabTodos cabTiraLivro
  DeleteRegKey SHCTX "Software\Classes\Cabeceira.Livro"
  DeleteRegKey SHCTX "Software\Classes\Cabeceira.Backup"
  DeleteRegKey SHCTX "Software\Classes\.cabeceira"
  DeleteRegKey SHCTX "Software\Cabeceira"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "Cabeceira"
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Cabeceira"
  ${endIf}
  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend
