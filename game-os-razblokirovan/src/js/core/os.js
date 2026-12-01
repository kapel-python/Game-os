// Общий «объект ОС»: сюда модули регистрируют свои методы (без циклических импортов).
export const os = {
  W: 393,
  H: 852,
  screen: null,
  layers: {},
  apps: {},
  appList: [],
  running: new Map(),
  current: null,
  view: 'lock',
  register(app) {
    this.apps[app.id] = app;
    this.appList.push(app);
  },
};
