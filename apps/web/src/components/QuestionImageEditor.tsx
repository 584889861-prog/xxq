
import { DeleteOutlined, PictureOutlined, PlusOutlined } from '@ant-design/icons';
import { Button as AntdButton, Image, Input, Popconfirm, Select, Tooltip } from 'antd';
import type { QuestionImage } from '../api/client';
import { IMAGE_RELATIVE_PATH_PATTERN, QUESTION_IMAGE_FIELD_OPTIONS } from '../appConstants';

export function QuestionImageEditor({ images, onChange }: { images: QuestionImage[]; onChange: (images: QuestionImage[]) => void }) {
  function updateImage(imageIndex: number, patch: Partial<QuestionImage>) {
    onChange(images.map((image, currentIndex) => {
      if (currentIndex !== imageIndex) {
        return image;
      }

      const relativePath = patch.relativePath ?? image.relativePath;
      return {
        ...image,
        ...patch,
        relativePath,
        publicPath: patch.publicPath ?? publicPathForRelativePath(relativePath)
      };
    }));
  }

  function addImage() {
    onChange([
      ...images,
      {
        field: 'questionHtml',
        url: '',
        relativePath: 'images/',
        localPath: '',
        publicPath: '/question-images/'
      }
    ]);
  }

  function removeImage(imageIndex: number) {
    onChange(images.filter((_, currentIndex) => currentIndex !== imageIndex));
  }

  return (
    <div className="imageEditor">
      <div className="editorSectionTitle">
        <span><PictureOutlined /> 图片</span>
        <Tooltip title="添加图片">
          <AntdButton type="text" icon={<PlusOutlined />} onClick={addImage} aria-label="添加图片" />
        </Tooltip>
      </div>
      {images.map((image, imageIndex) => (
        <div className="imageEditRow" key={`${image.field}:${image.relativePath}:${imageIndex}`}>
          <Select value={image.field} onChange={(field) => updateImage(imageIndex, { field })} options={QUESTION_IMAGE_FIELD_OPTIONS} />
          <Input value={image.url} placeholder="url" onChange={(event) => updateImage(imageIndex, { url: event.target.value })} />
          <Input value={image.relativePath} placeholder="relativePath" onChange={(event) => updateImage(imageIndex, { relativePath: event.target.value })} />
          <Input value={image.localPath} placeholder="localPath" onChange={(event) => updateImage(imageIndex, { localPath: event.target.value })} />
          {IMAGE_RELATIVE_PATH_PATTERN.test(image.relativePath) && (
            <Image
              src={publicPathForRelativePath(image.relativePath)}
              alt=""
              width={72}
              height={52}
              preview
            />
          )}
          <Popconfirm
            title="删除图片"
            description="确认删除这张图片？"
            okText="删除"
            cancelText="取消"
            onConfirm={() => removeImage(imageIndex)}
          >
            <AntdButton type="text" danger icon={<DeleteOutlined />} aria-label="删除图片" />
          </Popconfirm>
        </div>
      ))}
    </div>
  );
}

function publicPathForRelativePath(relativePath: string): string {
  const imageFileName = relativePath.split(/[\\/]/u).pop() ?? '';
  return `/question-images/${imageFileName}`;
}
