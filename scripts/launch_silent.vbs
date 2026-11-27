Set oShell = CreateObject("WScript.Shell")
Dim strDir
strDir = Left(WScript.ScriptFullName, InStrRev(WScript.ScriptFullName, "\"))
oShell.Run "powershell.exe -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & strDir & "launch_edge.ps1""", 0, False
