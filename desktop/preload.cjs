// Den enda bryggan mellan webbappen och Mac-skalet. Webbappen får bara skicka
// timerns status (för menyraden, skärmlåset och "ligg överst"), inget annat.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("dagraknareDesktop", {
  timerState: (state) => ipcRenderer.send("timer-state", {
    active: Boolean(state && state.active),
    paused: Boolean(state && state.paused),
    title: String((state && state.title) || "").slice(0, 40),
  }),
});
