' Runs run-server.cmd without a window. Skips if the server is already up.
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
folder = fso.GetParentFolderName(WScript.ScriptFullName)

On Error Resume Next
Set http = CreateObject("MSXML2.ServerXMLHTTP")
http.setTimeouts 2000, 2000, 2000, 2000
http.Open "GET", "http://localhost:4000/api/health", False
http.Send
If Err.Number = 0 Then
  If http.Status = 200 Then WScript.Quit
End If
On Error GoTo 0

shell.Run """" & folder & "\run-server.cmd""", 0, False
