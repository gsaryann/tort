// Настройки облачной синхронизации (Supabase)
// Заполните url и anonKey из настроек проекта Supabase (Project Settings -> API),
// чтобы цены и торты автоматически синхронизировались между всеми устройствами.
// Если поля пустые — сайт работает в локальном режиме (сохраняет в браузере).
window.TortApp = window.TortApp || {};
window.TortApp.CloudConfig = {
  url: '',
  anonKey: '',
  workspaceId: 'main'
};
