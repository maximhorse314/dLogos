interface Props {
  title?: string;
  message?: string;
  code?: number;
}

const ErrorView = ({
  code,
  message = "Sometimes Logos need a break. Please come back later!",
  title = ":(",
}: Props) => {
  return (
    <div className="grid min-h-full place-items-center bg-white px-6 py-24 sm:py-32 lg:px-8">
      <div className="text-center">
        {code ? (
          <p className="text-base font-semibold text-indigo-600">{code}</p>
        ) : null}
        <h2 className="mt-4 text-3xl font-bold tracking-tight text-gray-900 sm:text-5xl">
          {title}
        </h2>
        <p className="mt-6 text-base leading-7 text-gray-600">{message}</p>
      </div>
    </div>
  );
};

export default ErrorView;
