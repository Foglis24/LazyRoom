!macro customUnInstall
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/KEEP_APP_DATA" $R1
  ${If} ${Errors}
  ${AndIfNot} ${isUpdated}
    RMDir /r "$LOCALAPPDATA\LazyRoom\ai"
    RMDir "$LOCALAPPDATA\LazyRoom"
  ${EndIf}
!macroend
