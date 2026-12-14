import './ui/styles.css';
import { mountGameApp } from './app/gameApp';

const root = document.getElementById('app');
if (!root) {
  throw new Error('找不到根节点 #app');
}

void mountGameApp(root);
