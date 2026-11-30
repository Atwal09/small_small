const { PgStore } = require('./stores/pgStore');
const { JsonStore } = require('./stores/jsonStore');

let activeStore = null;

function getStore() {
  if (activeStore) return activeStore;
  if (process.env.DATABASE_URL) {
    activeStore = new PgStore();
  } else {
    activeStore = new JsonStore();
  }
  return activeStore;
}

function isUsingPostgres() {
  return Boolean(process.env.DATABASE_URL);
}

async function initDb() {
  const store = getStore();
  await store.init();
  return store;
}

async function resetDbForTests() {
  const store = getStore();
  await store.init();
  await store.resetForTests();
}

module.exports = {
  getStore,
  isUsingPostgres,
  initDb,
  resetDbForTests,
};
