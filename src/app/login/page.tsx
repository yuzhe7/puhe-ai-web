import type { Metadata } from 'next';
import LoginGate from '@/components/LoginGate';

export const metadata: Metadata = {
  title: '登录 · 谱合产教',
  description: '以高校教师 / 产业导师 / 学生身份对齐双侧知识网络，进入产教融合智能诊断工作台',
};

export default function LoginPage() {
  return <LoginGate />;
}
