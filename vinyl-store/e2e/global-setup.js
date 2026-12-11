//runs the normal seed before the tests so the test users and products exist
//the seed uses upserts, so running it again does not duplicate data
//(it also does not reset stock, which is why the tests read stock from the API instead of hardcoding it)
const { execSync } = require('child_process');
const path = require('path');

module.exports = async () => {
  if (process.env.E2E_SKIP_SEED === '1') return;
  execSync('npx prisma@5 db seed', {
    cwd: path.join(__dirname, '..', 'backend'),
    stdio: 'inherit',
  });
};
