// ═════════════════════════════════════════════════════════════════════════
//  СЦЕНАРИЙ (данные, а не код). Сейчас — небольшое ДЕМО, чтобы показать,
//  как работает движок: сообщения по расписанию, набор текста, выбор ответа,
//  флаги, «прочитано» как след, четвёртая стена.
//
//  Формат события:
//  { id, on:{type, ...}, if:{флаг:true/false}, actions:[...] }
//  Триггеры on.type: time(at: сек. от первой разблокировки) · after(event, delay)
//                    unlock · openApp(app) · readChat(chat) · reply(chat) · choice(id) · lowBattery
//  Действия: message{chat,text,typing,choices,photo} · notify{app,title,body,intent}
//            flag{key,value} · wait{ms} · battery{delta} · toast{text} · trace{type,data}
// ═════════════════════════════════════════════════════════════════════════

export const SCENARIO = {
  id: 'demo',
  events: [
    {
      id: 'demo-hello',
      on: { type: 'time', at: 6 },
      actions: [
        { type: 'message', chat: 'unknown', typing: 2200, text: 'Привет! 👋 Это демонстрационное сообщение движка: оно пришло по расписанию, с набором текста.', choices: [
          { id: 'hello-ok', text: 'Круто, продолжай', set: { demoFriendly: true } },
          { id: 'hello-who', text: 'Кто это?', set: { demoAsked: true } },
        ] },
      ],
    },
    {
      id: 'demo-hello-ok',
      on: { type: 'choice', id: 'hello-ok' },
      actions: [
        { type: 'wait', ms: 1200 },
        { type: 'message', chat: 'unknown', typing: 1800, text: 'Рад, что тебе нравится. Настоящий сюжет появится в следующих версиях.' },
      ],
    },
    {
      id: 'demo-hello-who',
      on: { type: 'choice', id: 'hello-who' },
      actions: [
        { type: 'wait', ms: 1000 },
        { type: 'message', chat: 'unknown', typing: 2000, text: 'Это просто тест. Но заметь: я знаю, что у тебя сейчас {time} — четвёртая стена в действии.' },
      ],
    },
    {
      // «Ты оставляешь следы»: открыл переписку — собеседник видит «прочитано»
      id: 'demo-maxim-seen',
      on: { type: 'readChat', chat: 'maxim' },
      if: { maximSeen: false },
      actions: [
        { type: 'flag', key: 'maximSeen', value: true },
        { type: 'wait', ms: 4500 },
        { type: 'message', chat: 'maxim', typing: 2500, text: 'О, ты прочитал(а). Ну так что, смотрел матч?' },
      ],
    },
    {
      id: 'demo-delivery',
      on: { type: 'time', at: 120 },
      actions: [{ type: 'message', chat: 'delivery', text: 'Курьер будет у вас через 15 минут.', notify: true }],
    },
  ],
};
