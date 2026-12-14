; BBASHI Chat app installer additions (electron-builder NSIS include).
; The app has push to talk built in, so the separate push-to-talk helper (and its older "Light Voice Chat"
; name) is stopped and removed, to have one thing listening for the key, not two.
!macro customInstall
  nsExec::Exec 'taskkill /IM "BBASHI-Chat-PTT.exe" /F'
  nsExec::Exec 'taskkill /IM "LightVoiceChat-PTT.exe" /F'
  Sleep 300
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "BBASHIChatPTT"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "LightVoiceChatPTT"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\BBASHIChatPTT"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LightVoiceChatPTT"
  Delete "$SMPROGRAMS\BBASHI Chat Push to Talk.lnk"
  Delete "$SMPROGRAMS\Light Voice Chat Push to Talk.lnk"
  RMDir /r "$LOCALAPPDATA\Programs\BBASHI Chat PTT"
  RMDir /r "$LOCALAPPDATA\Programs\Light Voice Chat PTT"
!macroend
