import { ProfileEditor } from '@/components/profile/profile-editor';

export const dynamic = 'force-dynamic';

export default function ProfilePage() {
  return (
    <div className="page narrow">
      <header className="page-head">
        <h1>学习画像</h1>
        <p>它决定每门课怎么讲：例子多一点还是推导多一点，取决于这里。</p>
      </header>
      <ProfileEditor />
    </div>
  );
}
