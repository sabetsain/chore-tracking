from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.schemas import AuthResponse, LoginRequest
from app.security import clear_session_cookie, set_session_cookie
from app.services import household_service

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


@router.post("/login", response_model=AuthResponse, status_code=status.HTTP_200_OK)
async def login(
    data: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
):
    client_ip = request.client.host if request.client else "unknown"
    auth_response = await household_service.login_member(db=db, data=data, client_ip=client_ip)
    set_session_cookie(response, request, auth_response.access_token)
    return auth_response


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(request: Request, response: Response):
    clear_session_cookie(response, request)
    response.status_code = status.HTTP_204_NO_CONTENT
    return response
