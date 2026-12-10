import type { Translations } from '../vi';

export const assistant: Translations = {
  title: 'Assistant',
  placeholder: 'Ask about trains, stations, times…',
  send: 'Send',
  stop: 'Stop',
  newConversation: 'New conversation',
  retry: 'Retry',
  emptyTitle: 'Ask about your train',
  boardLabel: 'Suggested questions board',
  suggestions: {
    route: 'Trains from Hanoi to Da Nang tomorrow',
    stops: 'Which stations does SE1 stop at?',
    station: 'Which trains stop at Hue station?',
  },
  typing: '…',
  tool: {
    search_trains: 'Looking up train schedules…',
    get_train: 'Checking train details…',
    get_station: 'Checking station details…',
    nearest_stations: 'Finding the nearest stations…',
    booking_link: 'Getting the booking link…',
  },
  error: {
    RATE_LIMITED: 'The assistant is getting too many questions. Wait about a minute, then retry.',
    UNAVAILABLE: 'The assistant is not responding right now. Try again in a few minutes.',
    BAD_RESPONSE: 'The assistant sent an answer that could not be read. Try again.',
    INTERNAL: 'The server hit a problem handling your question. Try again.',
    NETWORK: 'Lost connection to the server. Check your network, then retry.',
    ASSISTANT_UNAVAILABLE: 'The assistant is not enabled on this server.',
    generic: 'The message was not sent. Try again.',
  },
  openChat: 'Open assistant',
  closeChat: 'Close assistant',
};
