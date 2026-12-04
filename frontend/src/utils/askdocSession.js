const ASKDOC_TOKEN_KEY = 'askdoc_token';

export const getAskDocToken = () => sessionStorage.getItem(ASKDOC_TOKEN_KEY);

export const setAskDocToken = (token) => {
    if (!token) return;
    
    sessionStorage.setItem(ASKDOC_TOKEN_KEY, token);
};

export const clearAskDocToken = () => {
    sessionStorage.removeItem(ASKDOC_TOKEN_KEY);
};

export default ASKDOC_TOKEN_KEY;
