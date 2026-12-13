import './ui/styles.css';
import { mountSmokeApp } from './app/smokeApp';

const root = document.getElementById('app');
if (!root) {
  throw new Error('找不到根节点 #app');
}

void mountSmokeApp(root);
