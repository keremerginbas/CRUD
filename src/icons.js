import React from 'react';

const PATHS = {
  send: 'M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z',
  chats: 'M4 5h16v11H9l-5 4V5ZM8 9h8M8 12h5',
  contacts: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20c.4-3.6 3-5.5 6.5-5.5s6.100 1.900 6.500 5.500M16 4.300a3.500 3.500 0 0 1 0 6.400M18 14.800c2 .8 3.200 2.500 3.500 5.200',
  reports: 'M4 20h16M7 16v-5M12 16V5M17 16V9',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.500v5M9 14.500v5',
  upload: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4',
  add: 'M12 5v14M5 12h14',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  chevron: 'm6 9 6 6 6-6',
};
export const Icon = ({ name }) => <svg className="ico" viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS[name]} /></svg>;

const initials = (name) => name.trim().split(/\s+/).filter((_, i, a) => i === 0 || i === a.length - 1).map((w) => w[0]).join('').toLocaleUpperCase('tr-TR');
export const Avatar = ({ name }) => <span className="avatar" aria-hidden="true">{name && /\p{L}/u.test(name) ? initials(name) : <Icon name="contacts" />}</span>;
